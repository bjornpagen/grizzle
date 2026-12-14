/**
 * A crossing's former roles bound and renamed on PostgreSQL 19 (packages/grizzle/src/adapter/migrate/former-roles.ts
 * bindFormerRoles): an installation's roles created under a prefixed role space, as PS-1280 holds timeback's
 * (`timeback__timeback_lists__reader`), each a login with a SCRAM password, and the crossing that moves them to stems
 * (`<key>__reader`) under the connection's space.
 *
 * - **Bound and renamed.** Under the operator's stated prefix, every former role is bound by its OID; renamed by the
 *   migration identity, through the migration session, to its stem under the connection's space, each keeps its OID
 *   and its SCRAM verifier, and logs in with its password under its new name.
 * - **Refused.** A crossing whose roles stand only partly under the stated space is FormerRolesUnbound `partial`; one
 *   whose roles stand under both the connection's space and the stated one is `ambiguous`; one whose stated space holds
 *   none of them, nor the connection's, is `absent`. Nothing is renamed.
 *
 * Oracle: PostgreSQL's own catalog, pg_roles' OIDs and pg_authid's verifier, and a login under the new name.
 *
 * Features: bound and renamed, partial, ambiguous, absent.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, Redacted } from "effect"
import { bindFormerRoles } from "#adapter/migrate/former-roles.ts"
import { migrationSession } from "#adapter/migrate/session.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import { parseRolePrefix, type RoleSpace } from "#compiler/core/identity.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { testSql } from "#test/support/sql.ts"
import { Substrate, baseSubstrate, roleSession } from "#test/support/substrate/substrate.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

type FormerFeature = "bound and renamed" | "partial" | "ambiguous" | "absent"

const features: readonly [FormerFeature, ...Array<FormerFeature>] = [
	"bound and renamed",
	"partial",
	"ambiguous",
	"absent"
]

/** The names of a declared login and role as the cutover spelled their stems, under the level `timeback_lists`. */
const names = ["reader", "writer"] as const

const prefixed = (text: string): RoleSpace => {
	const prefix = parseRolePrefix(text)
	if (!prefix.ok) {
		throw new Error(`${text} is a role prefix`)
	}
	return { kind: "prefixed", prefix: prefix.value }
}

/** A role's name under `space`, by the specification: the stem itself, or `<prefix>__<stem>`. */
const under = (space: RoleSpace, stem: string): string =>
	space.kind === "stems" ? stem : `${space.prefix}__${stem}`

/** A crossing's former roles bind to the one space that holds them all, rename to stems keeping OIDs and SCRAM, and are refused as partial, ambiguous or absent otherwise. */
export const aCrossingsFormerRolesBindToTheSpaceTheDatabaseHoldsThemUnderAndRenameKeepingTheirOidsAndScram =
	property.exhaust(
		finite((source) => source.draw(element(features))),
		{
			box: "each way the cluster holds the crossing's former roles",
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: features satisfies ReadonlyArray<Reached<FormerFeature>>,
			check:
				({ caseSubstrate }, c: Case<FormerFeature>) =>
				(feature) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							c.note(feature)
							const substrate = yield* Substrate
							const allocated = yield* substrate.schema({ create: false, label: "former" })
							const key = parsedKey(allocated)
							/** The former space, as PS-1280's `timeback`; every role the case makes leads with the key's
							 * `<key>_`, which the allocation's finalizer drops. */
							const former = prefixed(`${allocated}_tb`)
							const stems = [
								`${allocated}_lists__${names[0]}`,
								`${allocated}_lists__${names[1]}`
							] as const
							const password = (role: string) => `pw-${role}`
							const create = (role: string) =>
								Effect.andThen(
									substrate.admin.query(
										`CREATE ROLE ${quoteIdent(role)} LOGIN PASSWORD ${quoteString(password(role))}`,
										[]
									),
									substrate.admin.query(
										`GRANT CONNECT ON DATABASE ${quoteIdent(substrate.database)} TO ${quoteIdent(role)}`,
										[]
									)
								)
							const placed: ReadonlyArray<string> =
								feature === "bound and renamed"
									? Arr.map(stems, (s) => under(former, s))
									: feature === "partial"
										? [under(former, stems[0])]
										: feature === "ambiguous"
											? [under(former, stems[0]), stems[1]]
											: []
							yield* Effect.forEach(placed, create, { discard: true })
							const tapped = yield* tappedSession({
								cluster: substrate.cluster,
								database: substrate.database,
								role: substrate.owner.role,
								password: substrate.owner.password
							})
							const connection: RoleSpace = { kind: "stems" }
							const m = migrationSession(
								tapped.session,
								{ database: substrate.database, roles: connection },
								tapped.signIns
							)
							const bound = yield* Effect.result(
								bindFormerRoles(m, {
									key,
									stems: [stems[0], stems[1]],
									stated: { kind: "stated", space: former }
								})
							)
							/** Each of `roles` pg_roles holds, with its OID, in code point order. */
							const roleOids = (roles: ReadonlyArray<string>) =>
								Effect.map(
									substrate.admin.queryValues(
										'SELECT rolname::text, oid::text FROM pg_catalog.pg_roles WHERE rolname::text = ANY($1::text[]) ORDER BY rolname COLLATE "C"',
										[roles]
									),
									Arr.map(([r, o]): readonly [string, number] => [String(r), Number(o)])
								)
							if (feature !== "bound and renamed") {
								assert.ok(bound._tag === "Failure", `${feature}: the binding is refused`)
								if (bound._tag !== "Failure") {
									return
								}
								const reason = bound.failure.reason
								assert.equal(reason._tag, "FormerRolesUnbound", "refused as FormerRolesUnbound")
								assert.equal(reason.fault.kind, feature, `refused as ${feature}`)
								const standing = yield* roleOids(placed)
								assert.deepEqual(
									Arr.map(standing, ([r]) => r),
									Arr.sort(placed, Order.String),
									"nothing is renamed"
								)
								return
							}
							assert.ok(
								bound._tag === "Success",
								"every former role stands under the stated space: bound"
							)
							if (bound._tag !== "Success") {
								return
							}
							const held = yield* roleOids(placed)
							const before = new Map(held)
							const boundRoles: ReadonlyArray<readonly [string, unknown]> = Arr.map(
								bound.success.roles,
								(r): readonly [string, unknown] => [r.role, r.oid]
							)
							assert.deepEqual(
								boundRoles,
								Arr.map(placed, (r): readonly [string, unknown] => [r, before.get(r)]),
								"bound, each former role by its OID"
							)
							/** The crossing's renames, `from` under the bound space, `to` under the connection's, as the migration identity
							 * sends them through the migration session. */
							const renamed = Arr.map(names, (n) => under(connection, `${allocated}__${n}`))
							const renames = Arr.map(Arr.zip(bound.success.roles, renamed), ([from, to]) =>
								oneShotStatement(
									testSql(`ALTER ROLE ${quoteIdent(from.role)} RENAME TO ${quoteIdent(to)}`),
									[]
								)
							)
							yield* m.apart(renames)
							const renamedHeld = yield* roleOids(renamed)
							const after = new Map(renamedHeld)
							const renamedOids: ReadonlyArray<unknown> = Arr.map(renamed, (r): unknown =>
								after.get(r)
							)
							assert.deepEqual(
								renamedOids,
								Arr.map(placed, (r): unknown => before.get(r)),
								"each renamed role keeps its OID"
							)
							const formerStanding = yield* roleOids(placed)
							assert.deepEqual(formerStanding, [], "no former name stands")
							const verifiers = yield* substrate.superuserRead((rows) =>
								rows(
									`SELECT rolname::text, starts_with(rolpassword, 'SCRAM-SHA-256$')::text FROM pg_catalog.pg_authid WHERE rolname::text IN (${Arr.join(Arr.map(renamed, quoteString), ", ")})`
								)
							)
							assert.deepEqual(
								Arr.map(verifiers, (row): unknown => row[1]),
								Arr.map(renamed, (): unknown => "true"),
								"each renamed role keeps its SCRAM verifier"
							)
							yield* Effect.forEach(
								Arr.zip(placed, renamed),
								([from, to]) =>
									Effect.gen(function* () {
										const session = yield* substrate.session(
											roleSession({ role: to, password: Redacted.make(password(from)) })
										)
										const answer = yield* session.answer("SELECT current_user::text", [])
										assert.deepEqual(answer.rows, [[to]], `${to} logs in with its password`)
									}).pipe(Effect.scoped),
								{ discard: true }
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "PostgreSQL's pg_roles OIDs, pg_authid's SCRAM verifiers and a login under the new name"
			},
			kept: [],
			kills: []
		}
	)
