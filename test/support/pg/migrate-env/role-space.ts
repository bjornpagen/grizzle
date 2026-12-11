/**
 * The role space a migration walk runs under (design section 9): where its installation's roles live in the cluster,
 * drawn beside the ambient search path, and the oracle a walk checks its roles by after every migration.
 *
 * An installation is its database and its role space (core/identity.ts RoleSpace): its roles at their stems, or each
 * under a role prefix, `<prefix>__<stem>`. A walk draws one of three: the stems; a prefix of an allocation's length; or
 * a prefix of exactly maxRolePrefixBytes, the bound past which a role set aside while logins are renamed
 * (`<prefix>____aside_<digest>`) would not fit PostgreSQL's identifier, so every login rename under it names a role of
 * exactly 63 bytes. Every prefix is a substrate allocation, so the roles under it are the allocation's and its
 * finalizer drops them.
 *
 * A role's stem is `<schema>__<name>`, so under a prefix at the bound a stem has 18 bytes left: no allocated schema
 * name fits it. A prefixed walk therefore declares a short schema of its own (prefixedSchemaName), `s` and 7 random
 * letters, which leaves a login's or role's name 8 bytes at the bound; its roles are the prefix's, and the schema dies with
 * the substrate's database, which a walk under a prefix takes fresh (Substrate.fresh). A walk at the stems installs
 * under its allocation, as every other walk does.
 */
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, type Scope, String as Str } from "effect"
import type { DbConnection } from "#adapter/types/layer.ts"
import {
	admittedIdentifier,
	identifierOf,
	identity,
	maxIdentifierBytes,
	maxRolePrefixBytes,
	parseRolePrefix,
	type RolePrefix,
	type RoleSpace,
	roleInSpace
} from "#compiler/core/identity.ts"
import type { SqlError } from "#test/support/pg.ts"
import { rolePrefix } from "#test/support/substrate/names.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The role space a walk draws: the stems, or a prefix of an allocation's length or at maxRolePrefixBytes. */
export type RoleSpaceDraw =
	| { readonly kind: "stems" }
	| { readonly kind: "prefixed"; readonly bytes: "short" | "bound" }

/** Every role space a walk draws, the stems first, so a shrunk walk runs at the stems. */
const roleSpaceDraws = [
	{ kind: "stems" },
	{ kind: "prefixed", bytes: "short" },
	{ kind: "prefixed", bytes: "bound" }
] as const satisfies ReadonlyArray<RoleSpaceDraw>

/** One of the three role spaces, drawn once per walk. */
export const roleSpaceGen: Gen<RoleSpaceDraw> = element<RoleSpaceDraw>(roleSpaceDraws)

/** The feature a role space reaches, as a walk notes it. */
export type RoleSpaceFeature =
	| "under its stems"
	| "under a short prefix"
	| "under a prefix at the bound"

export const roleSpaceFeature = (draw: RoleSpaceDraw): RoleSpaceFeature =>
	draw.kind === "stems"
		? "under its stems"
		: draw.bytes === "short"
			? "under a short prefix"
			: "under a prefix at the bound"

/**
 * The declared schema a prefixed walk installs: `s` and 7 random lowercase letters (about 33 bits), 8 bytes and its own
 * conversion, so two walks in one database are apart while a stem under the bound leaves its name 8 bytes.
 */
const prefixedSchemaName = (): string =>
	`s${Arr.join(
		Arr.map([...crypto.getRandomValues(new Uint8Array(7))], (b) =>
			String.fromCodePoint(0x61 + (b % 26))
		),
		""
	)}`

/**
 * A walk's role space resolved, by the space's kind: at the stems, the database it installs into and its allocated
 * schema; under a prefix, the prefix too, and the schema it declares (prefixedSchemaName). Its RoleSpace, its
 * rolePrefixBytes and the connection fields that place a connection in it are read off it (spaceOf, prefixBytesOf,
 * placedIn).
 */
export type WalkSpace =
	| { readonly kind: "stems"; readonly database: string; readonly schema: string }
	| {
			readonly kind: "prefixed"
			readonly prefix: RolePrefix
			readonly database: string
			readonly schema: string
	  }

/** The RoleSpace a walk's installation lives in. */
/**
 * The installation writer of the installation whose root schema is `schema` under `space`, as the cluster names it:
 * the role its flight functions run as (core/identity.ts identity.writer), which every installation creates beside its
 * logins and theory roles, and which grizzle roles lists.
 */
export const writerInSpace = (schema: string, space: RoleSpace): string => {
	const role = roleInSpace(
		space,
		identifierOf(identity.writer(admittedIdentifier<"schema">(schema)))
	)
	return role.ok ? role.value : assert.fail(`the writer of ${schema} fits the identifier`)
}

export const spaceOf = (w: WalkSpace): RoleSpace =>
	w.kind === "stems" ? { kind: "stems" } : { kind: "prefixed", prefix: w.prefix }

/** The configuration's rolePrefixBytes a walk drafts under: its prefix's bytes, 0 at the stems. */
export const prefixBytesOf = (w: WalkSpace): number =>
	w.kind === "stems" ? 0 : utf8Length(w.prefix)

/** The connection fields that place a connection in the walk's installation (DbConnection's): its database and its
 * role space. */
export const placedIn = (w: WalkSpace): Pick<DbConnection, "database" | "roleSpace"> => ({
	database: w.database,
	roleSpace: spaceOf(w)
})

/**
 * `draw` resolved on the substrate: at the stems, the substrate's database and an allocated schema labelled `label`;
 * under a prefix, an allocation of the draw's length as the prefix (at the bound, exactly maxRolePrefixBytes), the
 * substrate's database and a schema of its own (prefixedSchemaName).
 */
export const walkSpaceOf = (
	draw: RoleSpaceDraw,
	label: string
): Effect.Effect<WalkSpace, SqlError, Scope.Scope | Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		if (draw.kind === "stems") {
			const schema = yield* substrate.schema({ create: false, label })
			return { kind: "stems", database: substrate.database, schema }
		}
		const allocated =
			draw.bytes === "bound"
				? yield* substrate.schemaOfLength(label, maxRolePrefixBytes)
				: yield* substrate.schema({ create: false, label })
		const prefix = parseRolePrefix(allocated)
		assert.ok(prefix.ok, `the allocation ${allocated} is a role prefix`)
		return {
			kind: "prefixed",
			prefix: prefix.value,
			database: substrate.database,
			schema: prefixedSchemaName()
		}
	})

/** `stem` as the walk's space installs it: `<prefix>__<stem>` under a prefix; refused past the identifier. */
const spaced = (w: WalkSpace, stem: string): string => {
	const role = roleInSpace(spaceOf(w), stem)
	assert.ok(role.ok, `${stem} fits PostgreSQL's identifier under the walk's role space`)
	return role.value
}

/** The bytes a login's or role's name may take for its role to fill the identifier exactly under the walk's space. */
export const fillingNameBytes = (w: WalkSpace): number =>
	maxIdentifierBytes -
	(w.kind === "stems" ? 0 : utf8Length(w.prefix) + 2) -
	utf8Length(w.schema) -
	2

/** The prefix every role of the walk's installation, and no other's, starts with: its prefix's, else its schema's. */
const ownedLead = (w: WalkSpace): string =>
	w.kind === "stems" ? rolePrefix(w.schema) : `${w.prefix}__`

/** What a walk knows of its installation's roles after a migration, by each login's origin. */
export interface ExpectedRoles {
	/** Every PostgreSQL role the installation holds: each login's, each role's and its decoder login's. */
	readonly roles: ReadonlyArray<string>
	/** Each login's PostgreSQL role, by the origin it was first declared under. */
	readonly logins: ReadonlyMap<number, string>
	/** The stems of every role the migration set aside (a renamed login's old role, a role a rename took). */
	readonly setAside: ReadonlyArray<string>
}

/**
 * The roles after a migration, against what the walk expects: the roles the cluster holds under the installation's
 * lead are exactly `expected.roles` (the decoder login at the stems, `__live_<digest>`, read by its own name); no role
 * set aside is left under its aside name; and each login is the PostgreSQL role its origin was, its OID kept (`oids`,
 * filled on a login's first check). `what` names the step.
 */
export const rolesAfterStep = (
	w: WalkSpace,
	expected: ExpectedRoles,
	oids: Map<number, string>,
	what: string
): Effect.Effect<void, SqlError, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const lead = ownedLead(w)
		const owned = Arr.filter(expected.roles, Str.startsWith(lead))
		const held = yield* substrate.admin.queryValues(
			"SELECT r.rolname::text FROM pg_catalog.pg_roles AS r WHERE starts_with(r.rolname::text, $1::text)",
			[lead]
		)
		assertThat(
			Arr.map(held, ([name]) => String(name)),
			setOf(owned),
			`${what}: the roles under ${lead} are exactly the installation's`
		)
		const asides = Arr.map(expected.setAside, (stem) =>
			spaced(w, identifierOf(identity.roleAside(stem)))
		)
		const leftAside = yield* substrate.admin.queryValues(
			"SELECT r.rolname::text FROM pg_catalog.pg_roles AS r WHERE r.rolname::text = ANY ($1::text[])",
			[`{${Arr.join(asides, ",")}}`]
		)
		assert.deepEqual(leftAside, [], `${what}: no role set aside is left under its aside name`)
		for (const [origin, role] of expected.logins) {
			const rows = yield* substrate.admin.queryValues(
				"SELECT r.oid::text FROM pg_catalog.pg_roles AS r WHERE r.rolname = $1::text AND r.rolcanlogin",
				[role]
			)
			const [oid] = Arr.flatMap(rows, ([x]) => (typeof x === "string" ? [x] : []))
			assert.ok(
				oid !== undefined,
				`${what}: login ${String(origin)} is installed as no role ${role} that logs in`
			)
			const was = oids.get(origin)
			if (was === undefined) {
				oids.set(origin, oid)
			} else {
				assert.equal(
					oid,
					was,
					`${what}: login ${String(origin)}, now ${role}, is another role than it was`
				)
			}
		}
	})
