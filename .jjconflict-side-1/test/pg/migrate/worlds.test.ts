/**
 * Worlds across migrations on PostgreSQL 19: each case draws a starting version of a schema with worlds and a history
 * of one or two later versions, each turning a drawn set of the knobs a world rests on, and migrates through its
 * generated, reviewed folders (`migrated`: each drafted under the renames its version declares, applied by the real
 * runner, which drift-checks the catalog it reaches). The oracle is PostgreSQL's catalog: each login's and role's OID,
 * the drift check, Db.open's admission and the installed-catalog checker.
 *
 * The schema: documents of organizations on a tier (a roster, whose closed ids are smallint codes), each with a word
 * count and a cap (a domain), their shares and their notes (each its document's and its number there), and a stored
 * derived relation over the documents' word counts, the documents open in a unit of their own. Two contexts are read:
 * the session's subject, and a quota whose cap is the domain. `editor` holds the documents whole, so it reads the
 * derived relation in full, reads Capped (the documents at the quota's cap) and writes Mine, its notes under row
 * security; `viewer` holds the organizations and the tier whole, relations of the base alone; `tally` holds the
 * documents alone, so it reads the derived relation in full too. All three are of one login.
 *
 * The knobs, each a change a world rests on when it turns:
 * - a read query entry's head;
 * - a written entry's policy filter, among the notes of documents the subject owns, of documents shared with it, and
 *   its own, so a filter function reads another relation or stops reading one;
 * - a context's domain, the cap's least value, raised or lowered;
 * - the login's name, declared renamed (`--rename @desk=@counter`, and back);
 * - the tier's roster grown by a handle, a new names constant and roster domain under the viewer's view of the
 *   organizations, which decodes each organization's tier through the names constant;
 * - the word count retyped from integer to bigint, a column under the derived relation, whose table goes and comes back
 *   refilled, and under the editor's view of the documents.
 * A roster only grows and the word count only widens: a shrunk roster or a narrowed column is a declared drop or a data
 * step, which is another suite's.
 *
 * Properties, for every history:
 * - each folder applies and the drift check admits the catalog it reaches: every world object reading what changed was
 *   dropped before the change and created after it, in the same transaction;
 * - Db.open admits every role at the last snapshot;
 * - the installed-catalog checker finds nothing: among it, one whole view of each relation some role holds whole, the
 *   derived relation's one view granted SELECT to the editor and the tally, who read it in full, each whole view
 *   granted to exactly the roles holding its relation whole or reading it in full with USAGE on its schema of whole
 *   views, the viewer's on the base's alone, and a role's own schema standing only where it holds a query entry, the
 *   editor's alone;
 * - no migration recreates a login or a role: each keeps its OID across the versions, so a password and what other
 *   roles were granted survive, a renamed login included;
 * - each role holds, by its grant plan (physical/ddl/roles.ts grantedPrivileges, what the borrow rules read of what it
 *   writes), exactly the privileges PostgreSQL grants it on each stored relation's table, SELECT, INSERT, UPDATE and
 *   DELETE, a column privilege counting as its table's.
 *
 * Features: each knob's turn, the login renamed back, several knobs at once and a history of two migrations, each a
 * steered case constructs while it is pending: a start where the knob turns, and the turn.
 */

import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import { aimed } from "@bjornpagen/testing/gen"
import { assertThat, isEmpty, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { roleNameOf } from "#adapter/served/served.ts"
import { identifierOf, identity, type InstallationKey } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { grantedPrivileges } from "#compiler/physical/ddl/roles.ts"
import {
	aims,
	type Built,
	historyFeatures,
	historyGen,
	type Knobs,
	oidQuery,
	versionOf,
	type WorldsFeature
} from "#test/pg/migrate/worlds.fixtures.ts"
import { checkInstalled, installedScope } from "#test/support/catalog/installed.ts"
import { readCatalog } from "#test/support/catalog/read.ts"
import { type Version } from "#test/support/install-migrate.ts"
import { migrated } from "#test/support/installed.ts"
import { parsedKey, parsedName } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { withServedDb } from "#test/support/served-db.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * The privileges PostgreSQL role $1 holds on each table, by schema, name and privilege: SELECT, INSERT and UPDATE on the
 * table or on any of its columns, and DELETE on the table, which no column grant holds.
 */
const privilegesQuery = `SELECT n.nspname::text, c.relname::text, p.privilege FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) AS p(privilege)
WHERE c.relkind IN ('r', 'p')
	AND CASE p.privilege
		WHEN 'DELETE' THEN pg_catalog.has_table_privilege($1::text, c.oid, 'DELETE')
		ELSE pg_catalog.has_any_column_privilege($1::text, c.oid, p.privilege)
	END`

/**
 * The schemas of views (holding a view and no table) on which role $1 holds USAGE and of whose views it may SELECT
 * none: a schema it is let into for nothing it reads.
 */
const idleViewSchemasQuery = `SELECT n.nspname::text FROM pg_catalog.pg_namespace AS n
WHERE pg_catalog.has_schema_privilege($1::text, n.oid, 'USAGE')
	AND EXISTS (SELECT FROM pg_catalog.pg_class AS c WHERE c.relnamespace = n.oid AND c.relkind = 'v')
	AND NOT EXISTS (
		SELECT FROM pg_catalog.pg_class AS c WHERE c.relnamespace = n.oid AND c.relkind IN ('r', 'p', 'f', 'm')
	)
	AND NOT EXISTS (
		SELECT FROM pg_catalog.pg_class AS c
		WHERE c.relnamespace = n.oid AND c.relkind = 'v' AND pg_catalog.has_table_privilege($1::text, c.oid, 'SELECT')
	)
ORDER BY 1`

/** A version's worlds as PostgreSQL holds them: its login and each of its roles, as the login declares them. */
const worldsOf = (b: Built) => [b.login, ...Arr.map(Rec.values(b.login.roles), (r) => r.role)]

/** Worlds across migrations every history of the changes a world rests on migrates with its roles kept and its catalog admitted. */
export const worlds = property.explore(aimed(historyGen, aims), {
	needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
	/** Every situation is aimed at by a case constructed to reach it (aims), so its steered phase is one case per
	 * situation, derived. */
	budget: { floor: 1 },
	check:
		({ caseSubstrate }, reached: Case<WorldsFeature>) =>
		(h) =>
			Effect.provideServiceEffect(
				Effect.gen(function* () {
					reached.noteAll(historyFeatures(h))
					const versions = [h.start, ...h.later]
					const substrate = yield* Substrate
					const built: Array<Built> = []
					const keys: Array<InstallationKey> = []
					const version =
						(k: Knobs) =>
						(name: string): Version => {
							keys.push(parsedKey(name))
							const b = versionOf(name, k)
							built.push(b)
							return { schema: b.schema, logins: [b.login] }
						}
					const oids: Array<ReadonlyArray<string>> = []
					const m = yield* migrated({
						label: "worlds_mig",
						schemaName: { kind: "unique" },
						first: version(h.start),
						later: Arr.map(h.later, version),
						/** The one placeholder these versions draft: the word count's conversion, from its own value. */
						apply: {
							kind: "values",
							value: () =>
								`${quoteIdent(identifierOf(identity.column(parsedName("words"))))}::bigint`
						},
						/** Each login's rename, the one name a version takes from another, declared; nothing is dropped. */
						declared: (i) => {
							const from = versions[i - 1]
							const to = defined(versions[i], "a version")
							return from !== undefined && from.login !== to.login
								? {
										writes: [],
										renames: [
											{
												kind: "login",
												from: { kind: "login", login: parsedName(from.login) },
												to: { kind: "login", login: parsedName(to.login) }
											}
										],
										drops: []
									}
								: noDeclarations
						},
						observe: Option.some((i: number, owner: RawSession) =>
							Effect.gen(function* () {
								const b = defined(built[i], `version ${i}`)
								const found: Array<string> = []
								for (const world of worldsOf(b)) {
									const rows = yield* owner.values(oidQuery, [
										roleNameOf(world, defined(keys[0], "the installation's key"), { kind: "stems" })
									])
									for (const row of rows) {
										found.push(String(row[0]))
									}
								}
								oids.push(found)
							})
						)
					})
					/** Each version's login and roles are the same PostgreSQL roles. */
					const first = defined(oids[0], "the first version's roles")
					assert.equal(
						first.length,
						worldsOf(defined(built[0], "the first version")).length,
						"the first version's login and roles exist"
					)
					for (const later of oids.slice(1)) {
						assert.deepEqual(later, first, "a login and its roles keep their OIDs")
					}
					yield* m.reapply
					const last = defined(built[built.length - 1], "the last version")
					yield* withServedDb(m, last.login.roles.editor, { sub: "u_ann" }, () => Effect.void)
					yield* withServedDb(m, last.login.roles.viewer, {}, () => Effect.void)
					const read = yield* readCatalog(
						substrate.admin,
						m.key,
						mapNonEmpty(m.installation.names.levels, (level) => identifierOf(level))
					)
					assert.ok(read.kind === "present", `the migrated schema ${m.schema} is absent`)
					assert.deepEqual(
						checkInstalled(read.catalog, installedScope(m.installation, m.snapshot)),
						[]
					)
					/** Each relation PostgreSQL stores a table of, by its table's qualified name. */
					const tabled = new Map<string, string>(
						Arr.flatMap(Rec.toEntries(m.installation.laws.owned.relations), ([name, r]) => {
							if (
								r.kind === "relation" ||
								m.installation.checked.holding(name)?.kind === "stored"
							) {
								const table = m.installation.names.relation(name)
								return [[`${table.schema}.${table.name}`, name] as const]
							}
							return []
						})
					)
					const installed = Arr.flatMap(m.installation.worlds, (l) => l.roles)
					for (const { checked } of Arr.flatMap(m.installation.logins, (l) => l.roles)) {
						const name = checked.world.role.name
						const pgRole = defined(
							Option.getOrUndefined(Arr.findFirst(installed, (r) => r.name === name)),
							`the installed role ${name}`
						).role
						const rows = yield* m.owner.values(privilegesQuery, [pgRole])
						const held = Arr.flatMap(rows, (row) => {
							const relation = tabled.get(`${String(row[0])}.${String(row[1])}`)
							return relation === undefined ? [] : [`${relation} ${String(row[2])}`]
						})
						const stored = new Set(tabled.values())
						assertThat(
							Arr.flatMap(
								[...grantedPrivileges(m.installation.laws, checked)],
								([relation, privileges]) =>
									stored.has(relation) ? Arr.map([...privileges], (p) => `${relation} ${p}`) : []
							),
							setOf(held),
							`${name} holds by its grant plan exactly the table privileges PostgreSQL grants it`
						)
						const idleSchemas = yield* m.owner.values(idleViewSchemasQuery, [pgRole])
						assertThat(
							Arr.map(idleSchemas, (row) => String(row[0])),
							isEmpty(),
							`${name} holds USAGE on no schema of views where it reads none of them`
						)
					}
				}),
				Substrate,
				Effect.map(caseSubstrate, (taken) => taken.substrate)
			),
	oracle: {
		kind: "postgresql",
		name: "the catalog: each login's and role's OID across the versions, the runner's drift check, Db.open's admission, the installed-catalog checker, and each role's table privileges"
	},
	kept: [
		{
			token: ReplayToken("test/pg/migrate/worlds.test.ts#worlds:3fe.7:0.0.0.0.0"),
			reason:
				"Doc's words retyped from integer to bigint under the desk login, whose editor and tally hold Doc whole and read its table by column SELECT on its declared columns (lane F-LOCKCUT, VIEW-INLINE): the migration sets words aside and fills it again, a column PostgreSQL adds holding no privilege, and the column grants, the same before and after, were granted again nowhere, so the drift check found editor's and tally's SELECT of doc.words missing",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/deploy/diff/diff.ts",
			original:
				"\t\t\tconst added = c.columns.filter((column) => recreated.has(addedColumnKey(c.table, column)))\n",
			replacement: "\t\t\tconst added: Array<string> = []\n",
			why: "A column grant naming a column the migration adds again is granted again only where its value changes: a field set aside and filled again under its name holds no privilege, so a role's SELECT of it is missing after the migration (the drift check refuses it; the kept case's red)."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original:
				'\t\t? [grant(["EXECUTE"], { kind: "FUNCTION", names: mapNonEmpty(probes, (p) => p.name) })]\n',
			replacement: "\t\t? []\n",
			why: "A writable entry's key probes are granted to no one, so the role's first write through the entry fails its precheck with 42501; the checker passed it while it held a world function to at most one executor, never to the role whose entry it serves (neon-r2 h-judge#b11)."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original: "\t\tviewSchemas.set(view.schema.name, view.schema.node)\n",
			replacement:
				"\t\tfor (const w of whole.values()) {\n\t\t\tviewSchemas.set(w.schema.name, w.schema.node)\n\t\t}\n",
			why: "A role holding any relation whole is granted USAGE on every level's schema of whole views (physical/ddl/roles.ts), where it holds USAGE only on the schemas of the whole views it reads, so the viewer, who holds relations of the base alone, holds USAGE on the derived relation's level's schema of whole views: the installed-catalog checker finds it."
		},
		{
			file: "packages/engine/src/deploy/diff/declared.ts",
			original: "\tif (logins.size === 0) {",
			replacement: "\tif (logins.size >= 0) {",
			why: "A draft ignores every declared login rename, so the renamed login is a new PostgreSQL role and loses its OID."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original: "\tnew Map([...grants].map(([r, held]) => [r, new Set(held.keys())] as const))\n",
			replacement:
				'\tnew Map([...grants].map(([r, held]) => [r, new Set([...held].flatMap(([p, h]) => (h.kind === "table" ? [p] : [])))] as const))\n',
			why: "A column privilege not counted as its table's, so a privilege a role holds on its query entry's columns alone, the editor's on the notes it writes through Mine, reads as none, and the borrow rules miss what it writes."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original: "\t\tread.push(view.create.name)",
			replacement: "\t\tappendAll(read, [...whole.values()].map((v) => v.create.name))",
			why: "Every role is granted SELECT on every whole view, so the viewer reads the documents' whole view, which it does not hold: a read the installed-catalog checker refuses as a grant to a role not holding the relation."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original: "\t\tviewSchemas.set(view.schema.name, view.schema.node)",
			replacement: "\t\tafter.push(view.schema.node)",
			why: "A role holds SELECT on its whole views and no USAGE on their schema of whole views, so PostgreSQL refuses every read of them (42501), which the installed-catalog checker refuses as a missing USAGE."
		},
		{
			file: "packages/engine/src/sql/print.ts",
			original: `SECURITY \${fn.security} SET search_path = \${printedSearchPath}\${fn.language`,
			replacement: `SECURITY \${fn.security}\${fn.language`,
			why: "A SECURITY DEFINER function grizzle installs, a writable entry's filter and key probes among them, pins no search_path, so its body's runtime lookups (a PL/pgSQL body's bare operators, functions, relations and types) follow its caller's path, which a session sets as it likes: the installed-catalog checker refuses each such definer as searchPathUnfixed (neon finding of lane BORROW-SHARE, lane DEFINER-PATH)."
		}
	]
})
