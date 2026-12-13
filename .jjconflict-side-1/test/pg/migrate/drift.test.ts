/**
 * Drift across migrations on PostgreSQL 19: a hand change an operator makes to an installed schema persists across
 * every migrate until it is repaired, and each migration either meets it, heals it, or leaves it for the drift check
 * to name (adapter/admission/drift.ts, adapter/migrate/apply.ts).
 *
 * - **Property:** a walk of two to five migrations (migrate-gen/support.ts lawfulWalkDrawGen), installed and migrated step by
 *   step with its facts written before each migration (test/support/pg/migrate/walk.ts). After the installation of a
 *   drawn step, a hand change drawn among what its schema holds (test/support/drift/hand-change.ts): TRUNCATE on a table granted
 *   to a role of the installation, the migration identity's default privilege of it on the schema's tables, an
 *   immutability guard disabled, a function's body edited (any function of the schema, a body PostgreSQL stores as
 *   text or one it parses alike), a stray constant created, or a policy naming a role over a column. Then each migration in turn, its fate for the hand change predicted from its drafted statements:
 *   refused, PostgreSQL's refusal of the statement that changes a column the policy reads or drops a role a
 *   privilege, a default privilege or a policy depends on, by its SQLSTATE, after which the hand change is repaired
 *   (as the files that committed before the refusal left it) and the migration, run again, applies; healed, a statement dropping or creating again what the
 *   hand change changed, so the migration applies and its drift check admits the database; or surviving, the migration's
 *   files applied and its drift check refusing at the stage drift with exactly the hand change's facts under the names its
 *   renames left (a default privilege's grant on every table the migrations created since among them), each reported
 *   once and nothing else. A hand change surviving the last migration is repaired, and the reapply admits the database.
 *   After every migration the hand change no longer holds, the step holds its oracle: a fresh install's catalog and the
 *   carried rows.
 * - **Oracle:** specification: each arm's fate by statement (hand-change.ts fateOf) and its facts (changeFacts); and
 *   PostgreSQL, through its refusals, its catalog and the rows it reads back.
 * - **Features:** each arm surviving, a hand change refused, healed, and named after two migrations.
 * - **Kept:** a walk whose installation holds a text's NFC row function, a PL/pgSQL constant, whose body is edited by
 *   hand: red at 5dd7840e, which installed it, to this fix, its record holding no source digest.
 * - **Kills:** the drift check reporting no privilege of a role, no default privilege, no disabled trigger, or no
 *   policy fact of a role; holding no PL/pgSQL constant's source to its digest; describing a function of a parsed body
 *   by less than its whole definition.
 */

import type { Pending } from "@bjornpagen/testing/features"
import { followed, steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, type Option } from "effect"
import {
	type DriftFeature,
	driftCase,
	driftCaseSteered,
	driftSituations
} from "#test/pg/migrate/drift.fixtures.ts"
import { resolveRenamedDraw } from "#test/support/pg/migrate-gen/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A hand change persists across every migrate until repaired, and each migration meets it, heals it or leaves it named exactly by the drift check. */
export const driftAcrossMigrations = property.explore(
	steered((steering: Option.Option<Pending<DriftFeature>>) =>
		followed(driftCaseSteered(steering), (c) => resolveRenamedDraw(c.draw))
	),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: driftSituations,
		check:
			({ substrate }, notes: Case<DriftFeature>) =>
			([c, p]) =>
				Effect.provideServiceEffect(
					driftCase(p, c, notes),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "each change's fate by the statements its migration drafts and the facts the drift check names of it, exactly; PostgreSQL's refusals, a fresh install's catalog and the carried rows after the change no longer holds"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/migrate/drift.test.ts#driftAcrossMigrations:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.1.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.uca.0"
				),
				reason:
					"A text column's NFC CHECK calls its row function, a PL/pgSQL constant (physical/ddl/row-functions.ts), and its body edited by hand survives the next migration: the record held a constant by its header alone and the drift check held no PL/pgSQL constant's source to a digest, so the migration applied clean (red from 5dd7840e, which installed the row function); every function is recorded by the form PostgreSQL stores its body in, a PL/pgSQL constant with its source's digest (deploy/snapshot/recorded.ts RecordedConstant)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: "\t\t\t\t\t\tout.push(privilegeFact(d, r.role))\n",
				replacement: "",
				why: "A role's privilege beyond the snapshot's is never drift, so a table granted by hand to an installation's role is admitted."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original:
					'\t\t\t\t\t\tout.push({ kind: d.kind, fact: { kind: "defaultPrivilege", grant: d.grant } })\n',
				replacement: "",
				why: "The owner's default privileges are never drift, so one granted by hand reaches every table a later migration creates unseen."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: '\t\t\t\t\t\t\tC.ne(g.col("tgenabled"), C.letter("O")),',
				replacement: '\t\t\t\t\t\t\tC.ne(g.col("tgenabled"), g.col("tgenabled")),',
				why: "A trigger is described without its enabled state, so a disabled immutability guard is admitted."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original:
					'\t\t\t\t\t\t\tfact: { kind: "policy", role: r.role, policy: d.policy.name, table: d.policy.table }\n',
				replacement: '\t\t\t\t\t\t\tfact: { kind: "role", role: r.role }\n',
				why: "A policy naming a role is reported as the role itself, so the report no longer says which policy on which table acts for it."
			},
			{
				file: "packages/engine/src/deploy/admission/manifest.ts",
				original:
					'\t\t\ts.kind === "recordedDeclaredFunction" ||\n\t\t\ts.kind === "recordedConstant"\n',
				replacement: '\t\t\ts.kind === "recordedDeclaredFunction"\n',
				why: "A PL/pgSQL constant's source is held to no digest, so a row function's body edited by hand is admitted."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: '\t\t\t\t\t\t\t\t\tresult: C.catalogCall("pg_get_functiondef", [p.col("oid")])',
				replacement: '\t\t\t\t\t\t\t\t\tresult: C.text("parsed")',
				why: "A function of a parsed body, an SQL constant, a literal pack or a world function, is described by its kind alone, so its body edited by hand is admitted."
			}
		]
	}
)
