import { Array as Arr, Effect, Result } from "effect"
import {
	type FormerRole,
	FormerRolesUnbound,
	type FormerSpaceFault,
	type MigrateError,
	stopped
} from "#adapter/migrate/errors.ts"
import { apartRows, type MigrationSession } from "#adapter/migrate/session.ts"
import { oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import type { CatalogQuery } from "#adapter/wire/statement.ts"
import type { InstallationKey, RoleSpace } from "#compiler/plan/common.ts"
import { C, emitCatalog, roleInSpace, textArrayParam } from "#compiler/plan/migrate.ts"

/**
 * The role space the operator states a crossing's former roles stand under, for this one crossing (`grizzle migrate
 * --former-role-prefix <prefix>`, parsed by parseRolePrefix into a prefixed space): `unstated`, so the connection's own
 * space is the one candidate; or `stated`, a second candidate beside it. A fact of the database the crossing reads,
 * never a setting of the configuration, and never a fallback: the space is bound only where the database bears it out
 * (bindFormerRoles).
 */
export type StatedFormerSpace =
	| { readonly kind: "unstated" }
	| { readonly kind: "stated"; readonly space: RoleSpace }

/**
 * The space a crossing binds its former roles under (bindFormerRoles): the one candidate under which pg_roles holds
 * every role the record names, each as it stands. The crossing renames each `role` to its stem under the connection's
 * space; `from` is bound here, `to` by the connection.
 */
export interface BoundFormerRoles {
	readonly space: RoleSpace
	readonly roles: Arr.NonEmptyReadonlyArray<FormerRole>
}

/** The candidates: the connection's space, then the stated one where it is another. */
export const formerCandidates = (
	connection: RoleSpace,
	stated: StatedFormerSpace
): Arr.NonEmptyReadonlyArray<RoleSpace> =>
	stated.kind === "stated" && !sameSpace(stated.space, connection)
		? [connection, stated.space]
		: [connection]

const sameSpace = (a: RoleSpace, b: RoleSpace): boolean =>
	a.kind === "stems" ? b.kind === "stems" : b.kind === "prefixed" && a.prefix === b.prefix

/** A role pg_roles holds, by name, with its OID. */
interface HeldRole {
	readonly role: string
	readonly oid: number
}

/**
 * The binding by what pg_roles holds, `held`: the one candidate under which every stem's role is held and under which
 * no other candidate holds any; else the fault. A stem whose role passes 63 bytes under a candidate is not held under
 * it (roleInSpace), as PostgreSQL could hold no such role.
 */
export const decideFormerSpace = (
	candidates: Arr.NonEmptyReadonlyArray<RoleSpace>,
	stems: Arr.NonEmptyReadonlyArray<string>,
	held: ReadonlyMap<string, number>
): Result.Result<BoundFormerRoles, Exclude<FormerSpaceFault, { readonly kind: "unread" }>> => {
	const under = Arr.map(candidates, (space) => {
		const found = Arr.map(stems, (stem) => {
			const role = roleInSpace(space, stem)
			const oid = role.ok ? held.get(role.value) : undefined
			return role.ok && oid !== undefined
				? ({ kind: "held", role: { stem, role: role.value, oid } } as const)
				: ({ kind: "lacking", stem } as const)
		})
		return {
			space,
			held: Arr.flatMap(found, (f) => (f.kind === "held" ? [f.role] : [])),
			lacking: Arr.flatMap(found, (f) => (f.kind === "lacking" ? [f.stem] : []))
		}
	})
	const holding = Arr.flatMap(under, (u) =>
		Arr.isArrayNonEmpty(u.held) ? [{ space: u.space, held: u.held, lacking: u.lacking }] : []
	)
	if (!Arr.isArrayNonEmpty(holding)) {
		return Result.fail({ kind: "absent", candidates })
	}
	if (holding.length > 1) {
		return Result.fail({ kind: "ambiguous", spaces: Arr.map(holding, (u) => u.space) })
	}
	const [one] = holding
	return Arr.isArrayNonEmpty(one.lacking)
		? Result.fail({
				kind: "partial",
				space: one.space,
				held: Arr.map(one.held, (r) => r.stem),
				lacking: one.lacking
			})
		: Result.succeed({ space: one.space, roles: one.held })
}

const pgRoles = C.from("pg_roles", "r")

/** The roles among the names $1 that pg_roles holds, each with its OID, by exact name. */
const rolesNamed: CatalogQuery<HeldRole> = {
	sql: emitCatalog(
		C.query(
			[C.asText(pgRoles.col("rolname")), C.asText(pgRoles.col("oid"))],
			[pgRoles.item],
			[C.any(C.asText(pgRoles.col("rolname")), C.arrayParam(1, "text"))]
		)
	),
	what: "a role's name and OID",
	row: ([role, oid]) => {
		const n = oid === undefined ? Number.NaN : Number(oid)
		return role === undefined || !Number.isSafeInteger(n) || n <= 0 ? undefined : { role, oid: n }
	}
}

/**
 * The binding of a crossing's former roles: pg_roles read once, by exact name, for every stem the crossing's record
 * names under every candidate (formerCandidates), then decided (decideFormerSpace). The crossing binds each rename's
 * `from` under the bound space and its `to` under the connection's; a role ended between this read and the rename's
 * transaction refuses that transaction whole (PostgreSQL's ALTER ROLE ... RENAME), so no crossing is half bound.
 */
export const bindFormerRoles = (
	session: MigrationSession,
	crossing: {
		readonly key: InstallationKey
		readonly stems: Arr.NonEmptyReadonlyArray<string>
		readonly stated: StatedFormerSpace
	}
): Effect.Effect<BoundFormerRoles, MigrateError<FormerRolesUnbound>> => {
	const candidates = formerCandidates(session.installation.roles, crossing.stated)
	const names = Arr.dedupe(
		Arr.flatMap(candidates, (space) =>
			Arr.flatMap(crossing.stems, (stem) => {
				const role = roleInSpace(space, stem)
				return role.ok ? [role.value] : []
			})
		)
	)
	return session.apart([oneShotStatement(rolesNamed.sql, [textArrayParam(names)])]).pipe(
		Effect.flatMap((answers) => Effect.fromResult(apartRows(rolesNamed, sentAnswer(answers, 0)))),
		Effect.mapError((failure) =>
			stopped(new FormerRolesUnbound({ key: crossing.key, fault: { kind: "unread", failure } }))
		),
		Effect.flatMap((held) =>
			decideFormerSpace(
				candidates,
				crossing.stems,
				new Map(Arr.map(held, (h) => [h.role, h.oid] as const))
			).pipe(
				Result.mapError((fault) => stopped(new FormerRolesUnbound({ key: crossing.key, fault }))),
				Effect.fromResult
			)
		)
	)
}
