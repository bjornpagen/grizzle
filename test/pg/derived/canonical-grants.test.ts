/**
 * An anonymous stored canonical relation's table (analysis/derived/canonical.ts), which no role names, is read by
 * exactly the roles that see whole every relation its definition reads (schema/own.ts roleSeesWhole, analysis/schema.ts
 * CheckedSchema serves): its rows are then a function of rows the role sees, so the installation grants such a role
 * SELECT on exactly the table's heading columns, which its programs read in the join's place, the table itself and no
 * view, so a call locks no view (physical/ddl/roles.ts heldWhole, wholeGrants); a role that sees a relation the
 * definition reads narrowed, or not at all, is granted nothing on it (the installed-catalog checker,
 * test/support/catalog/verify.ts).
 *
 * The box is canonical-grants.fixtures.ts: a Document-local join of a place with its note, imported by a live relation
 * at each link's target, across documents, so the join is stored and anonymous; a full role holding every relation
 * whole, whose program reads the live relation, and a partial role holding the places and the links alone. Each case
 * installs the schema as `grizzle generate` drafts it, loads its places, notes and links, and reads the catalog's
 * privileges on the join's table and the full role's program's rows.
 *
 * The oracle is PostgreSQL's: has_any_column_privilege of each role on the join's table, and the program's rows against the
 * rule restated, a read PostgreSQL would refuse with 42501 were the grant missing. The box, exhausted: three places of
 * two documents, a link to each, and a note at each of a drawn set of them, none to all three.
 *
 * Features: no note at a linked place, notes at some.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf, sizeIs } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order, Record as Rec, Result } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { isRecord } from "#compiler/core/record.ts"
import {
	builtOf,
	factsOf,
	type GrantsCase,
	grantsCase,
	linkedRows,
	rowText
} from "#test/pg/derived/canonical-grants.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { readOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { installGenerated, loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { ownerSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

type GrantsFeature = "no note at a linked place" | "notes at some linked places"

/** Whether `role` holds SELECT on the table named `table`, and the columns of it it holds SELECT on, by the catalog. */
const privilegeQuery = `SELECT pg_catalog.has_table_privilege($1::text, c.oid, 'SELECT'),
pg_catalog.array_to_string(ARRAY(SELECT a.attname::text FROM pg_catalog.pg_attribute AS a
WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
AND pg_catalog.has_column_privilege($1::text, c.oid, a.attnum, 'SELECT') ORDER BY a.attname COLLATE "C"), ',')
FROM pg_catalog.pg_class AS c WHERE c.relname = $2::text AND c.relkind = 'r'`

/** How many views read the table named `table`, by the catalog's dependencies of their rules. */
const viewQuery = `SELECT count(DISTINCT v.oid)::int FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_depend AS d ON d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjid = c.oid
JOIN pg_catalog.pg_rewrite AS w ON d.classid = 'pg_catalog.pg_rewrite'::regclass AND w.oid = d.objid
JOIN pg_catalog.pg_class AS v ON v.oid = w.ev_class AND v.relkind = 'v'
WHERE c.relname = $1::text AND c.relkind = 'r'`

/** An anonymous canonical table is granted to the roles seeing its reads whole, read by their programs, and to no other. */
export const anAnonymousCanonicalTableIsGrantedExactlyToTheRolesThatSeeEveryRelationItReadsWhole =
	property.exhaust(finite(grantsCase), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"no note at a linked place",
			"notes at some linked places"
		] satisfies ReadonlyArray<Reached<GrantsFeature>>,
		check:
			({ substrate }, notes: Case<GrantsFeature>) =>
			(c: GrantsCase) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						notes.note(
							Arr.isReadonlyArrayEmpty(c.notes)
								? "no note at a linked place"
								: "notes at some linked places"
						)
						const generated = yield* installGenerated(
							(name) => {
								const built = builtOf(name)
								return { schema: built.schema, logins: [built.login] }
							},
							{ label: "canonical_grants", ambient: ordinarySession }
						)
						const installed = generated.installed
						const built = builtOf(installed.declared)
						const stored = Arr.filter(
							[...installed.installation.checked.canonical.values()],
							(r) => r.holding.kind === "stored"
						)
						assert.equal(stored.length, 1, "the join, and it alone, is stored")
						const join = defined(stored[0], "the join")
						assert.ok(
							!Rec.has(installed.installation.owned.relations, join.subject.name),
							"the join is anonymous: no derived relation names it"
						)
						const table = identifierOf(identity.view(join.digest))
						const taken = yield* Substrate
						const owner = yield* taken.session({
							...ownerSession(),
							label: "owner canonical_grants"
						})
						const granted = (role: string) =>
							Effect.map(owner.values(privilegeQuery, [role, table]), (rows) => {
								assertThat(
									rows,
									sizeIs(1),
									`the installation holds the join's table ${table}, once`
								)
								return { table: rows[0]?.[0], columns: rows[0]?.[1] }
							})
						const heading = Arr.join(
							Arr.sort(
								Arr.map(
									join.holding.kind === "stored" ? join.holding.analysis.heading : [],
									(col) => installed.installation.names.column(join.subject.name, col.name)
								),
								Order.String
							),
							","
						)
						const full = yield* granted(installed.role(built.full))
						const partial = yield* granted(installed.role(built.partial))
						assert.deepEqual(
							full,
							{ table: false, columns: heading },
							"the full role, which sees the places and the notes whole, holds SELECT on exactly the join's heading columns, never the table's"
						)
						assert.deepEqual(
							partial,
							{ table: false, columns: "" },
							"the partial role, which sees no note, holds nothing on the join's table"
						)
						const views = yield* owner.values(viewQuery, [table])
						assert.deepEqual(views, [[0]], "no view reads the join's table: it has no whole view")
						yield* loadMigrated(installed, factsOf(c))
						yield* withServedDb(
							installed,
							built.login.roles.full,
							{},
							({ ctx: db, loadWithTables }) =>
								Effect.gen(function* () {
									const loaded = yield* loadWithTables(built.programs)
									const answered = yield* Effect.result(
										readOnce(memberCalls(db, member(loaded.members, "linked")))({
											params: {},
											facts: {}
										})
									)
									if (Result.isFailure(answered)) {
										return assert.fail(
											`the full role's program reads the join's table: ${Formatter.format(answered.failure)}`
										)
									}
									assertThat(
										Arr.map(answered.success, (row) =>
											isRecord(row)
												? rowText({ doc: row["doc"], at: row["at"], v: row["v"] })
												: "not a row"
										),
										multisetOf([...linkedRows(c)]),
										"the full role's program reads each link at its noted target, the join read from its table"
									)
								})
						)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's has_table_privilege on the join's table for each role, and the full role's program's rows against the rule restated"
		},
		box: "a Document-local join imported by a live relation across documents, a full role reading it and a partial role seeing no note, a note at each of a drawn set of three linked places",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					'\t\t\t\tif (c.holding.kind === "stored" && c.subject.reads.every(seesWhole)) {\n',
				replacement: '\t\t\t\tif (c.holding.kind === "stored") {\n',
				why: "Every role reads every stored canonical relation's table, the partial role, which sees no note, among them: it is granted SELECT on the join's table and reads the notes' values through it."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\t...anonymousTables(checked).map((t) => t.name)\n",
				replacement: "\t...anonymousTables(checked).slice(0, 0).map((t) => t.name)\n",
				why: "No role is granted SELECT on the anonymous table its programs read, so the full role's read of the live relation is refused with 42501 as its executor starts."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original:
					'\t\t\t\t\tr.fields.map((f) => f.column).filter((c) => !holdsColumn(held, relation, "SELECT", c))\n',
				replacement:
					'\t\t\t\t\tr.fields.map((f) => f.column).filter((c) => !holdsColumn(held, relation, "SELECT", c)).slice(1)\n',
				why: "A role holding the join whole is granted SELECT on all but one of its heading's columns: its scope is narrower than the whole view it replaced, which the catalog's column privileges show."
			}
		]
	})
