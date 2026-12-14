/**
 * What the property of qti-logins.test.ts reads: QTI's five logins as their source names them before and after the v1
 * rename, the facts of an installation's roles PostgreSQL keeps by OID, and each login's probes, positive and denied,
 * as it signs in.
 *
 * Every fact is read by OID, never by name: the rename changes every role's and every schema's name, so a fact read by
 * name before it cannot be compared after it. A role's OID is what ALTER ROLE ... RENAME keeps, with its memberships,
 * its default privileges, what it owns, what it was granted and its SCRAM verifier, whose salted key PostgreSQL derives
 * from the password alone, never the role's name, so a login signs in under its new name with the password it had.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Order, String as Str } from "effect"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { expectSqlstate } from "#test/support/substrate/expect.ts"
import type { Credentials, RawSession } from "#test/support/substrate/session.ts"
import { roleSession, Substrate, type TextRows } from "#test/support/substrate/substrate.ts"

/** QTI's five logins, by the word each one's name holds (QTI-V1-NAMES, approved 14 Dec 2026, option a). */
export const qtiLogins = ["reader", "scan", "writer", "metadata", "loader"] as const
export type QtiLogin = (typeof qtiLogins)[number]

/** A login's name in qti-pie's source before its v1 rename, `timeback_<word>_app`: PS-1280's
 * `timeback__timeback_lists__timeback_<word>_app` under the deployment prefix `timeback`. */
export const beforeName = (login: QtiLogin): string => `timeback_${login}_app`

/** A login's name in qti-pie's source after its v1 rename, `<word>_app`, which the key `qti` installs as
 * `qti__<word>_app`. */
export const afterName = (login: QtiLogin): string => `${login}_app`

/** The `--rename` declarations that carry each login across: `@timeback_<word>_app=@<word>_app`. */
export const loginRenames: ReadonlyArray<string> = Arr.map(
	qtiLogins,
	(login) => `@${beforeName(login)}=@${afterName(login)}`
)

/** A list of texts as an SQL array of text constants. */
export const textArray = (texts: ReadonlyArray<string>): string =>
	`ARRAY[${Arr.join(Arr.map(texts, quoteString), ", ")}]::text[]`

/** A cell the superuser read, which a catalog column of no NULL always holds. */
const cell = (value: string | null, what: string): string => {
	assert.ok(value !== null, `${what}: no NULL`)
	return value
}

/** Rows read as texts, one line each, columns joined by a tab, sorted, so two reads compare as lists. */
const lines = (rows: TextRows): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(rows, (row) =>
			Arr.join(
				Arr.map(row, (v) => v ?? "<none>"),
				"\t"
			)
		),
		Order.String
	)

/** The OIDs of every role whose name begins with `lead`, an installation's roles. */
export const roleOidsUnder = (lead: string) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT r.oid::text FROM pg_catalog.pg_roles AS r WHERE pg_catalog.starts_with(r.rolname, ${quoteString(lead)}) ORDER BY r.oid`
			)
		)
	).pipe(Effect.map((rows) => Arr.map(rows, (row) => cell(row[0] ?? null, "a role's OID"))))

/** The OIDs of every schema whose name is in `schemas`. */
export const schemaOids = (schemas: ReadonlyArray<string>) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT n.oid::text FROM pg_catalog.pg_namespace AS n WHERE n.nspname = ANY(${textArray(schemas)}) ORDER BY n.oid`
			)
		)
	).pipe(Effect.map((rows) => Arr.map(rows, (row) => cell(row[0] ?? null, "a schema's OID"))))

/** An OID list as an SQL array of oid. */
export const oidArray = (oids: ReadonlyArray<string>): string =>
	`ARRAY[${Arr.join(Arr.map(oids, quoteString), ", ")}]::oid[]`

/**
 * Every fact PostgreSQL keeps of the roles `roles` (OIDs) and the objects of the schemas `schemas` (OIDs), each a
 * sorted list of lines naming roles and objects by OID alone, so the facts of one installation before and after a
 * rename compare equal exactly when the rename kept them:
 * - `roles`: each role's attributes but its name, and its password verifier, whole;
 * - `memberships`: each grant of a role to a role, its grantor and its ADMIN, INHERIT and SET options;
 * - `defaults`: each default privilege any of the roles holds or grants, by its grantee;
 * - `owned`: each relation, schema, function and type of the schemas, by its owner;
 * - `privileges`: each privilege a role holds on a relation (per column too), a function or a schema of the schemas,
 *   as PostgreSQL's ACLs grant it, by grantor and grantee.
 */
export interface RoleFacts {
	readonly roles: ReadonlyArray<string>
	readonly memberships: ReadonlyArray<string>
	readonly defaults: ReadonlyArray<string>
	readonly owned: ReadonlyArray<string>
	readonly privileges: ReadonlyArray<string>
}

/** The RoleFacts of `roles` over `schemas`, read in one snapshot as the bootstrap superuser. */
export const roleFacts = (roles: ReadonlyArray<string>, schemas: ReadonlyArray<string>) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			Effect.gen(function* () {
				const r = oidArray(roles)
				const n = oidArray(schemas)
				const attributes = yield* rows(
					`SELECT a.oid::text, a.rolsuper::text, a.rolinherit::text, a.rolcreaterole::text, a.rolcreatedb::text,
						a.rolcanlogin::text, a.rolreplication::text, a.rolbypassrls::text, a.rolconnlimit::text,
						coalesce(a.rolpassword, '<no password>'), coalesce(a.rolvaliduntil::text, '<forever>')
					FROM pg_catalog.pg_authid AS a WHERE a.oid = ANY(${r})`
				)
				const settings = yield* rows(
					`SELECT d.setrole::text, d.setdatabase::text, x.setting FROM pg_catalog.pg_db_role_setting AS d,
						pg_catalog.unnest(d.setconfig) AS x(setting) WHERE d.setrole = ANY(${r})`
				)
				const memberships = yield* rows(
					`SELECT m.roleid::text, m.member::text, m.grantor::text, m.admin_option::text, m.inherit_option::text,
						m.set_option::text FROM pg_catalog.pg_auth_members AS m WHERE m.roleid = ANY(${r}) OR m.member = ANY(${r})`
				)
				const defaults = yield* rows(
					`SELECT d.defaclrole::text, d.defaclnamespace::text, d.defaclobjtype::text, x.grantor::text, x.grantee::text,
						x.privilege_type, x.is_grantable::text FROM pg_catalog.pg_default_acl AS d,
						pg_catalog.aclexplode(d.defaclacl) AS x WHERE d.defaclrole = ANY(${r}) OR x.grantee = ANY(${r})`
				)
				const owned = yield* rows(
					`SELECT 'relation', c.oid::text, c.relowner::text FROM pg_catalog.pg_class AS c WHERE c.relnamespace = ANY(${n})
					UNION ALL SELECT 'schema', s.oid::text, s.nspowner::text FROM pg_catalog.pg_namespace AS s WHERE s.oid = ANY(${n})
					UNION ALL SELECT 'function', p.oid::text, p.proowner::text FROM pg_catalog.pg_proc AS p WHERE p.pronamespace = ANY(${n})
					UNION ALL SELECT 'type', t.oid::text, t.typowner::text FROM pg_catalog.pg_type AS t WHERE t.typnamespace = ANY(${n})`
				)
				const privileges = yield* rows(
					`SELECT 'relation', c.oid::text, x.grantor::text, x.grantee::text, x.privilege_type, x.is_grantable::text
						FROM pg_catalog.pg_class AS c, pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) AS x
						WHERE c.relnamespace = ANY(${n})
					UNION ALL SELECT 'column ' || at.attname, c.oid::text, x.grantor::text, x.grantee::text, x.privilege_type, x.is_grantable::text
						FROM pg_catalog.pg_attribute AS at JOIN pg_catalog.pg_class AS c ON c.oid = at.attrelid,
						pg_catalog.aclexplode(at.attacl) AS x WHERE c.relnamespace = ANY(${n}) AND at.attacl IS NOT NULL
					UNION ALL SELECT 'function', p.oid::text, x.grantor::text, x.grantee::text, x.privilege_type, x.is_grantable::text
						FROM pg_catalog.pg_proc AS p, pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) AS x
						WHERE p.pronamespace = ANY(${n})
					UNION ALL SELECT 'schema', s.oid::text, x.grantor::text, x.grantee::text, x.privilege_type, x.is_grantable::text
						FROM pg_catalog.pg_namespace AS s, pg_catalog.aclexplode(coalesce(s.nspacl, pg_catalog.acldefault('n', s.nspowner))) AS x
						WHERE s.oid = ANY(${n})`
				)
				return {
					roles: [...lines(attributes), ...Arr.map(lines(settings), (l) => `setting\t${l}`)],
					memberships: lines(memberships),
					defaults: lines(defaults),
					owned: lines(owned),
					privileges: lines(privileges)
				} satisfies RoleFacts
			})
		)
	)

/** The name of the role of OID `oid` now. */
export const roleNameOf = (oid: string) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT r.rolname::text FROM pg_catalog.pg_roles AS r WHERE r.oid = ${quoteString(oid)}::oid`
			)
		)
	).pipe(Effect.map((rows) => cell(rows[0]?.[0] ?? null, `the role of OID ${oid}`)))

/** Whether the role of OID `oid` holds a SCRAM-SHA-256 verifier, the form whose key no name enters. */
export const holdsScram = (oid: string) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT pg_catalog.starts_with(a.rolpassword, 'SCRAM-SHA-256$')::text FROM pg_catalog.pg_authid AS a WHERE a.oid = ${quoteString(oid)}::oid`
			)
		)
	).pipe(Effect.map((rows) => rows[0]?.[0] === "true"))

/** A probe of one privilege on one table, run as an actor: a statement that touches no row and needs that privilege
 * alone. */
export type Privilege = "SELECT" | "INSERT" | "UPDATE" | "DELETE"
const privileges: ReadonlyArray<Privilege> = ["SELECT", "INSERT", "UPDATE", "DELETE"]

/** A table of the schemas, by OID, with its columns a write may name (none generated, none an identity ALWAYS). */
interface ProbedTable {
	readonly oid: string
	readonly kind: "table" | "view"
	readonly columns: ReadonlyArray<string>
}

/** Every relation of the schemas `schemas` (OIDs) a probe reads or writes: tables, partitioned tables and views. */
export const probedTables = (schemas: ReadonlyArray<string>) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT c.oid::text, CASE WHEN c.relkind IN ('r', 'p') THEN 'table' ELSE 'view' END,
					coalesce(pg_catalog.string_agg(a.attname::text, ',' ORDER BY a.attnum) FILTER (WHERE a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity <> 'a'), '')
				FROM pg_catalog.pg_class AS c LEFT JOIN pg_catalog.pg_attribute AS a ON a.attrelid = c.oid
				WHERE c.relnamespace = ANY(${oidArray(schemas)}) AND c.relkind IN ('r', 'p', 'v', 'm')
				GROUP BY c.oid, c.relkind ORDER BY c.oid`
			)
		)
	).pipe(
		Effect.map((rows) =>
			Arr.map(rows, (row): ProbedTable => ({
				oid: cell(row[0] ?? null, "a relation's OID"),
				kind: row[1] === "table" ? "table" : "view",
				columns: Arr.filter(Str.split(row[2] ?? "", ","), Str.isNonEmpty)
			}))
		)
	)

/** The statement probing `privilege` on `table`, named `name` now, or none where no statement needs it alone. */
const probeStatement = (
	table: ProbedTable,
	name: string,
	privilege: Privilege
): string | undefined => {
	const first = table.columns[0]
	switch (privilege) {
		case "SELECT":
			return `SELECT 1 FROM ${name} LIMIT 0`
		case "INSERT":
			return table.kind === "table" && first !== undefined
				? `INSERT INTO ${name} (${Arr.join(Arr.map(table.columns, quoteIdent), ", ")}) SELECT ${Arr.join(
						Arr.map(table.columns, (c) => `(NULL::${name}).${quoteIdent(c)}`),
						", "
					)} WHERE false`
				: undefined
		case "UPDATE":
			return table.kind === "table" && first !== undefined
				? `UPDATE ${name} SET ${quoteIdent(first)} = NULL WHERE false`
				: undefined
		case "DELETE":
			return table.kind === "table" ? `DELETE FROM ${name} WHERE false` : undefined
	}
}

/**
 * What PostgreSQL requires of the probe of `privilege` on `table` (probeStatement), as its privilege functions state it
 * for `actor`: a SELECT of no column needs SELECT on some column (has_any_column_privilege), an INSERT naming every
 * writable column INSERT on each, an UPDATE setting the first UPDATE on it, a DELETE DELETE on the table; a column
 * privilege counts where the table's is held too.
 */
const stating = (actor: string, table: ProbedTable, privilege: Privilege): string => {
	const a = `${quoteString(actor)}::oid`
	const t = `${quoteString(table.oid)}::oid`
	const column = (c: string, p: string) =>
		`pg_catalog.has_column_privilege(${a}, ${t}, ${quoteString(c)}, ${quoteString(p)})`
	switch (privilege) {
		case "SELECT":
			return `SELECT pg_catalog.has_any_column_privilege(${a}, ${t}, 'SELECT')`
		case "INSERT":
			return `SELECT ${Arr.join(
				Arr.map(table.columns, (c) => column(c, "INSERT")),
				" AND "
			)}`
		case "UPDATE":
			return `SELECT ${column(table.columns[0] ?? "", "UPDATE")}`
		case "DELETE":
			return `SELECT pg_catalog.has_table_privilege(${a}, ${t}, 'DELETE')`
	}
}

/**
 * Each probe of the login `login` signed in, as itself and as each role it may SET ROLE to, on each table of
 * `tables`: `<actor OID> <table OID> <privilege> allowed|denied`, judged by PostgreSQL (42501 denied), and the same
 * line as PostgreSQL's privilege functions state what the probe needs (stating), so a probe agrees with the catalog. A probe touches no row: it
 * runs in a transaction rolled back.
 */
export const probeLogin = (login: Credentials, tables: ReadonlyArray<ProbedTable>) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const session: RawSession = yield* s.session({
			...roleSession(login),
			label: `probe ${login.role}`
		})
		const signedIn = yield* session.values(
			"SELECT r.oid::text FROM pg_catalog.pg_roles AS r WHERE r.rolname = CURRENT_USER",
			[]
		)
		const self = defined(signedIn[0]?.[0], `${login.role} signs in`)
		const settable = yield* session.values(
			`SELECT m.roleid::text FROM pg_catalog.pg_auth_members AS m WHERE m.member = ${quoteString(String(self))}::oid AND m.set_option ORDER BY 1`,
			[]
		)
		const actors = [String(self), ...Arr.map(settable, (row) => String(row[0]))]
		const seen: Array<string> = []
		const stated: Array<string> = []
		for (const actor of actors) {
			const actorName = String(
				defined(
					(yield* session.values(`SELECT ${quoteString(actor)}::oid::regrole::text`, []))[0]?.[0],
					`the role of OID ${actor}`
				)
			)
			for (const table of tables) {
				const name = String(
					defined(
						(yield* session.values(
							`SELECT ${quoteString(table.oid)}::oid::regclass::text`,
							[]
						))[0]?.[0],
						`the relation of OID ${table.oid}`
					)
				)
				for (const privilege of privileges) {
					const statement = probeStatement(table, name, privilege)
					if (statement === undefined) {
						continue
					}
					const held = yield* session.values(stating(actor, table, privilege), [])
					const holds = held[0]?.[0] === true
					stated.push(`${actor} ${table.oid} ${privilege} ${holds ? "allowed" : "denied"}`)
					yield* session.values("BEGIN", [])
					yield* session.values(`SET LOCAL ROLE ${quoteIdent(actorName)}`, [])
					const ran = yield* Effect.result(session.values(statement, []))
					yield* session.values("ROLLBACK", [])
					if (ran._tag === "Success") {
						seen.push(`${actor} ${table.oid} ${privilege} allowed`)
					} else {
						yield* expectSqlstate(Effect.fail(ran.failure), "42501").pipe(Effect.orDie)
						seen.push(`${actor} ${table.oid} ${privilege} denied`)
					}
				}
			}
		}
		assert.deepEqual(seen, stated, `${login.role}: every probe as PostgreSQL's privileges state it`)
		return seen
	}).pipe(Effect.scoped)
