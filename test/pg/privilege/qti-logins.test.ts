/**
 * QTI's five logins across the v1 rename on PostgreSQL 19: an installation of PS-1280's shape, drafted at a grizzle
 * commit before installation keys under a role prefix (test/pg/migrate/v1-adoption.fixtures.ts installedAtPin), its
 * logins `<prefix>__<top level>__timeback_<word>_app` as PS-1280's are `timeback__timeback_lists__timeback_<word>_app`,
 * populated, is carried to V1 by this grizzle's `grizzle generate`, each login renamed by its declared rename
 * (`--rename @timeback_<word>_app=@<word>_app`), and `grizzle migrate`, in place: its logins become `<key>__<word>_app`,
 * as `qti__<word>_app` under the key `qti` (QTI-V1-NAMES, approved 14 Dec 2026, option a).
 *
 * Before the rename and after it, the case reads by OID (qti-logins.fixtures.ts RoleFacts) and probes each login signed
 * in, as itself and as each role it may SET ROLE to, on every relation of the installation (probeLogin):
 * - the rename creates and drops no role: the roles under the key after it are exactly, by OID, the roles under the
 *   prefix before it, none is left under the prefix, and each login is the role it was, named `<key>__<word>_app`;
 * - every role keeps its attributes, its memberships (grantor, ADMIN, INHERIT and SET options), the default privileges
 *   it holds or grants, everything it owns and every privilege it holds or grants, the new internals schema's own
 *   lines aside; no setting of a role names a schema or a role by a name the rename left;
 * - each login's probes are the same after as before, each as PostgreSQL's privileges state it: every login reads, the
 *   reader and the scan login write nothing (42501), the writer, metadata and loader logins write;
 * - each login holds a SCRAM-SHA-256 verifier and signs in under its new name; the verifier it held before the rename,
 *   set again verbatim on the renamed role, signs it in with the password it had under its old name, so the window
 *   between the rename and grizzle's sign-in of its logins refuses no login; and its old name signs in no more.
 *
 * Oracle (specification): PostgreSQL's catalog by OID before the rename, its own privilege functions and its sign-in.
 *
 * Box, exhausted: each commit before installation keys an installation of QTI's was drafted at (keylessPins), PS-1280's
 * T1 2248ec04 and main's last keyless 11b84f98, each populated in every level. Features: each pin and each login.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, isEmpty } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Redacted, Result, String as Str } from "effect"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import {
	adoptedWorkspace,
	installedAtPin,
	type KeylessPin,
	keylessPins,
	letterKey,
	levelsOf,
	loginRenames,
	ranOk,
	schemasOf,
	timebackLogins
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import {
	holdsScram,
	probedTables,
	probeLogin,
	type RoleFacts,
	roleFacts,
	roleNameOf,
	oidArray,
	roleOidsUnder,
	schemaOids,
	textArray
} from "#test/pg/privilege/qti-logins.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { loginPassword } from "#test/support/pg.ts"
import type { Credentials } from "#test/support/substrate/session.ts"
import { baseSubstrate, roleSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A login's word, as its feature names it. */
type LoginWord = (typeof timebackLogins)[number]["role"]

type Feature = `at ${KeylessPin}` | `the ${LoginWord} login across the rename`

/** The credentials the harness signs a login role `role` in with (test/support/pg.ts loginPassword). */
const credentialsOf = (role: string) =>
	Effect.map(Substrate, (s): Credentials => ({
		role,
		password: Redacted.make(loginPassword(s.cluster, role))
	}))

/** RoleFacts without each role's verifier, which grizzle's sign-in of its logins sets again after a rename: the
 * attributes line holds the verifier at its tenth column. */
const withoutVerifiers = (facts: RoleFacts): RoleFacts => ({
	...facts,
	roles: Arr.map(
		Arr.filter(facts.roles, (l) => !Str.startsWith("setting\t")(l)),
		(l) => Arr.join(Arr.remove(Str.split(l, "\t"), 9), "\t")
	)
})

/** The verifier the role of OID `oid` holds, whole. */
const verifierOf = (oid: string) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT a.rolpassword FROM pg_catalog.pg_authid AS a WHERE a.oid = ${quoteString(oid)}::oid`
			)
		)
	).pipe(Effect.map((rows) => defined(rows[0]?.[0] ?? undefined, `the verifier of OID ${oid}`)))

/** Whether `credentials` opens a new connection and runs a statement there. */
const signsIn = (credentials: Credentials) =>
	Effect.flatMap(Substrate, (s) =>
		s.session({ ...roleSession(credentials), label: `sign in ${credentials.role}` })
	).pipe(
		Effect.flatMap((session) => session.values("SELECT 1", [])),
		Effect.scoped,
		Effect.result,
		Effect.map((r) => r._tag === "Success")
	)

/** Every relation, function and type of the schemas of OIDs `schemas`, by OID: its kind and qualified name. */
const objectNames = (schemas: ReadonlyArray<string>) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT c.oid::text, 'relation ' || c.relkind::text || ' ' || c.oid::regclass::text FROM pg_catalog.pg_class AS c WHERE c.relnamespace = ANY(${oidArray(schemas)})
				UNION ALL SELECT p.oid::text, 'function ' || p.oid::regprocedure::text FROM pg_catalog.pg_proc AS p WHERE p.pronamespace = ANY(${oidArray(schemas)})
				UNION ALL SELECT t.oid::text, 'type ' || t.oid::regtype::text FROM pg_catalog.pg_type AS t WHERE t.typnamespace = ANY(${oidArray(schemas)})
				UNION ALL SELECT n.oid::text, 'schema ' || n.nspname::text FROM pg_catalog.pg_namespace AS n WHERE n.oid = ANY(${oidArray(schemas)})`
			)
		)
	).pipe(Effect.map((rows) => new Map(Arr.map(rows, (r) => [r[0] ?? "", r[1] ?? ""] as const))))

/** An ownership or privilege fact line (`<kind>\t<OID>\t…`) with its object named as `names` knows it by its OID. */
const namedOf = (names: ReadonlyMap<string, string>, line: string): string => {
	const [, oid = "", ...rest] = Str.split(line, "\t")
	return `${names.get(oid) ?? "unnamed"} (${oid}) ${Arr.join(rest, " ")}`
}

/** QTI's five logins keep their roles, memberships, defaults, ownership, privileges and SCRAM sign-in across the v1 rename, each probed positive and denied. */
export const qtisFiveLoginsKeepTheirRolesPrivilegesAndSignInAcrossTheV1RenameInPlace =
	property.exhaust(
		finite((source) => source.draw(element(keylessPins))),
		{
			box: "each keyless pin an installation of QTI's was drafted at, populated in every level",
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: [
				...Arr.map(keylessPins, (pin): Feature => `at ${pin}`),
				...Arr.map(timebackLogins, (l): Feature => `the ${l.role} login across the rename`)
			],
			check:
				({ substrate }, c: Case<Feature>) =>
				(pin) =>
					Effect.gen(function* () {
						c.note(`at ${pin}`)
						const s = yield* Substrate
						const at = yield* installedAtPin(pin, "rows in every level")
						const top = levelsOf(at.key).lists
						const roles = yield* roleOidsUnder(`${at.prefix}__`)
						const schemaNamesBefore = yield* schemasOf(at.key)
						const schemasBefore = yield* schemaOids(schemaNamesBefore)
						const before = yield* roleFacts(roles, schemasBefore)
						const namedBefore = yield* objectNames(schemasBefore)
						/** The root level's schema, by its OID before the crossing renames it: the schema named by the key. */
						const [rootSchema = ""] = yield* schemaOids([at.key])
						const tables = yield* probedTables(schemasBefore)
						const logins = yield* Effect.forEach(timebackLogins, (l) =>
							Effect.gen(function* () {
								const name = `${at.prefix}__${top}__${l.before}`
								const oid = defined(
									(yield* s.superuserRead((rows) =>
										rows(
											`SELECT r.oid::text FROM pg_catalog.pg_roles AS r WHERE r.rolname = ${quoteString(name)}`
										)
									))[0]?.[0] ?? undefined,
									`the login ${name} at ${pin}`
								)
								assert.ok(Arr.contains(roles, oid), `${name} is a role under the prefix`)
								const credentials = yield* credentialsOf(name)
								const probes = yield* probeLogin(credentials, tables)
								const verifier = yield* verifierOf(oid)
								return { l, name, oid, credentials, probes, verifier }
							})
						)

						const ws = yield* adoptedWorkspace(at.key, {
							kind: "copied",
							from: `${at.workspace}/migrations`
						})
						const caFile = s.cluster.tls.caFile
						yield* ranOk(repoRoot, ws, ["generate", ...loginRenames], "the v1 rename", caFile)
						yield* ranOk(
							repoRoot,
							ws,
							["migrate", "--former-role-prefix", at.prefix],
							"the v1 rename",
							caFile
						)

						const left = yield* roleOidsUnder(`${at.prefix}__`)
						assertThat(left, isEmpty(), `no role is left under the prefix ${at.prefix}`)
						const after = yield* roleOidsUnder(`${at.key}__`)
						const madeRoles = Arr.filter(after, (o) => !Arr.contains(roles, o))
						assertThat(
							madeRoles,
							isEmpty(),
							"the rename makes no role under the key: each is a role of the prefix before, by OID"
						)
						const standingRoles = yield* s.superuserRead((rows) =>
							rows(
								`SELECT r.oid::text FROM pg_catalog.pg_roles AS r WHERE r.oid = ANY(${oidArray(roles)}) ORDER BY r.oid`
							)
						)
						assert.deepEqual(
							Arr.map(standingRoles, (row) => row[0] ?? ""),
							roles,
							"every role of the prefix before stands, by OID, its decoder's among them"
						)
						const schemaNamesAfter = yield* schemasOf(at.key)
						const schemasAfter = yield* schemaOids(schemaNamesAfter)
						const kept = Arr.filter(schemasAfter, (o) => Arr.contains(schemasBefore, o))
						assert.deepEqual(
							kept,
							schemasBefore,
							"every schema of the installation is the one it was, by OID"
						)
						const made = Arr.filter(schemasAfter, (o) => !Arr.contains(schemasBefore, o))
						const factsAfter = yield* roleFacts(roles, schemasAfter)
						/** A fact line of a schema the rename made, the internals schema, whose OID no schema held before. */
						const ofMade = (line: string) =>
							Arr.some(made, (o) => Str.startsWith(`schema\t${o}\t`)(line))
						const namedAfter = yield* objectNames(schemasAfter)
						/**
						 * The facts whose identity the crossing keeps, by OID: every schema, role, table, view and whole view, and every
						 * object any installation role holds a privilege on. grizzle's internal composite types and judge and probe
						 * functions are code, not state (no rows, no grant to any installation role), and the crossing may restate them
						 * in the internals schema (lead ruling (a), 14 Dec 2026, on PIN 6: consistent with stateHolders, schemas, roles
						 * and non-derived tables protected, and Bjorn's identity requirement over views and data objects).
						 */
						const loginOids = Arr.filterMap(before.roles, (l) => {
							const cols = Str.split(l, "\t")
							return cols[5] === "true" ? Result.succeed(cols[0]) : Result.failVoid
						})
						/**
						 * Whether V1's target grants a login USAGE on the root level's schema, read off a fresh V1 install of the same
						 * model (09's adoptedWorkspace, empty): the target is the truth, so where the fresh install's logins hold none
						 * on the schema that holds Item, the crossing revokes it as intended (lead ruling, 14 Dec 2026: let the fresh
						 * install decide), and the comparison leaves those facts out; where they hold it, the revoke is a failure.
						 */
						const freshKey = yield* letterKey("fresh")
						const freshWs = yield* adoptedWorkspace(freshKey, { kind: "empty" })
						yield* ranOk(repoRoot, freshWs, ["generate"], "the fresh install", caFile)
						yield* ranOk(repoRoot, freshWs, ["migrate"], "the fresh install", caFile)
						const freshLogins = Arr.map(timebackLogins, (l) => `${freshKey}__${l.after}`)
						const freshUsage = yield* s.superuserRead((rows) =>
							rows(
								`SELECT x.grantee::regrole::text || ' USAGE on ' || n.nspname::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace,
								pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) AS x
								WHERE c.relname = 'item' AND c.relkind = 'r' AND pg_catalog.starts_with(n.nspname, ${quoteString(freshKey)})
								AND x.privilege_type = 'USAGE' AND x.grantee::regrole::text = ANY(${textArray(freshLogins)})`
							)
						)
						const freshStanding = yield* s.superuserRead((rows) =>
							rows(
								`SELECT r.rolname::text FROM pg_catalog.pg_roles AS r WHERE r.rolname = ANY(${textArray(freshLogins)})`
							)
						)
						assert.equal(
							freshStanding.length,
							freshLogins.length,
							"the fresh install holds the five logins"
						)
						const targetGrantsRootUsage = freshUsage.length > 0
						const rootUsageOfLogin = (l: string) => {
							const [kind, oid = "", , grantee = "", privilege = ""] = Str.split(l, "\t")
							return (
								!targetGrantsRootUsage &&
								kind === "schema" &&
								oid === rootSchema &&
								privilege === "USAGE" &&
								Arr.contains(loginOids, grantee)
							)
						}
						const strip = (facts: RoleFacts, names: ReadonlyMap<string, string>): RoleFacts => {
							const granted = new Set(
								Arr.flatMap(facts.privileges, (l) => {
									const [, oid = "", , grantee = ""] = Str.split(l, "\t")
									return Arr.contains(roles, grantee) ? [oid] : []
								})
							)
							const kept = (l: string) => {
								const [kind, oid = ""] = Str.split(l, "\t")
								const name = names.get(oid) ?? ""
								return (
									!ofMade(l) &&
									(kind === "schema" ||
										Str.startsWith("column ")(kind) ||
										Arr.some(["relation r ", "relation p ", "relation v ", "relation m "], (k) =>
											Str.startsWith(k)(name)
										) ||
										granted.has(oid))
								)
							}
							return {
								...withoutVerifiers(facts),
								owned: Arr.filter(facts.owned, kept),
								privileges: Arr.filter(facts.privileges, (l) => kept(l) && !rootUsageOfLogin(l))
							}
						}
						const keptFacts = strip(factsAfter, namedAfter)
						const wasFacts = strip(before, namedBefore)
						/** The objects a fact line of one side holds that the other lacks, named as each side knew them. */
						const lost = Arr.map(
							Arr.filter(
								[...wasFacts.owned, ...wasFacts.privileges],
								(l) => !Arr.contains([...keptFacts.owned, ...keptFacts.privileges], l)
							),
							(l) => namedOf(namedBefore, l)
						)
						const madeObjects = Arr.map(
							Arr.filter(
								[...keptFacts.owned, ...keptFacts.privileges],
								(l) => !Arr.contains([...wasFacts.owned, ...wasFacts.privileges], l)
							),
							(l) => namedOf(namedAfter, l)
						)
						assert.deepEqual(
							keptFacts,
							wasFacts,
							`every role keeps its attributes, memberships, default privileges, ownership and privileges by OID; a fresh V1 install grants: ${
								Arr.join(
									Arr.map(freshUsage, (r) => r[0] ?? ""),
									", "
								) || "no login USAGE on its root level's schema"
							}; facts gone: ${Arr.join(lost, ", ")}; facts new: ${Arr.join(madeObjects, ", ")}`
						)
						const goneNames = [
							...Arr.filter(schemaNamesBefore, (n) => !Arr.contains(schemaNamesAfter, n)),
							...Arr.map(logins, (l) => l.name)
						]
						const oldNames = yield* s.superuserRead((rows) =>
							rows(
								`SELECT d.setrole::text || ' ' || x.setting FROM pg_catalog.pg_db_role_setting AS d, pg_catalog.unnest(d.setconfig) AS x(setting), pg_catalog.unnest(${textArray(goneNames)}) AS g(name)
							WHERE d.setrole = ANY(${oidArray(roles)}) AND x.setting ~ ('\\m' || g.name || '\\M')`
							)
						)
						assertThat(
							oldNames,
							isEmpty(),
							"no role's setting names a schema or a role by a name the rename left"
						)

						const tablesAfter = yield* probedTables(schemasAfter)
						for (const login of logins) {
							c.note(`the ${login.l.role} login across the rename`)
							const name = `${at.key}__${login.l.after}`
							const renamed = yield* roleNameOf(login.oid)
							assert.equal(renamed, name, `${login.name} is ${name}, its OID kept`)
							const scram = yield* holdsScram(login.oid)
							assert.ok(scram, `${name} holds a SCRAM-SHA-256 verifier`)
							const credentials = yield* credentialsOf(name)
							const probes = yield* probeLogin(
								credentials,
								Arr.filter(tablesAfter, (t) => Arr.some(tables, (b) => b.oid === t.oid))
							)
							assert.deepEqual(
								probes,
								login.probes,
								`${name} is allowed and denied exactly what ${login.name} was`
							)
							const reads = Arr.some(probes, (p) => Str.endsWith(" SELECT allowed")(p))
							assert.ok(reads, `${name} reads`)
							const writes = Arr.filter(probes, (p) =>
								Arr.some(["INSERT", "UPDATE", "DELETE"], (w) => Str.endsWith(` ${w} allowed`)(p))
							)
							if (login.l.role === "reader" || login.l.role === "scan") {
								assertThat(writes, isEmpty(), `${name} writes nothing`)
							} else {
								assert.ok(writes.length > 0, `${name} writes`)
							}
							const oldSignsIn = yield* signsIn(login.credentials)
							assert.equal(oldSignsIn, false, `${login.name} signs in no more`)
							yield* s.superuser(
								`ALTER ROLE ${quoteIdent(name)} PASSWORD ${quoteString(login.verifier)}`
							)
							const carried = yield* signsIn({ role: name, password: login.credentials.password })
							assert.ok(
								carried,
								`${name} signs in with the verifier ${login.name} held, by the password it had`
							)
						}
					}).pipe(
						Effect.scoped,
						Effect.provideServiceEffect(
							Substrate,
							Effect.map(substrate, (taken) => taken.substrate)
						)
					),
			oracle: {
				kind: "specification",
				name: "PostgreSQL's catalog by OID before the rename, its privilege functions and its sign-in (QTI-V1-NAMES option a)"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/print.ts",
					original: `\`ALTER ROLE \${printRole(statement.name)} RENAME TO \${printRole(statement.to)}\``,
					replacement: `\`CREATE ROLE \${printRole(statement.to)} LOGIN\``,
					why: "A login renamed is a new role beside the old one: its OID, memberships and privileges are not the old login's, and the old name stays under the prefix."
				}
			]
		}
	)
