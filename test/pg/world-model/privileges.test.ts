import { ReplayToken } from "@bjornpagen/testing/property"
import { installs, tamperMigratedRequired } from "#test/pg/world-model/privileges.fixtures.ts"
import {
	drawnRealities,
	programProperty,
	tamperThenMigrate
} from "#test/support/worlds/drive/suite.ts"

/**
 * Least privilege: a migrate over a tampered catalog either rewrites what was tampered with, ends refusing the drift it
 * leaves, or, where its folder drops or creates again an object the tamper removed, or drops a role the tamper granted a
 * privilege to, stops at that statement with its file rolled back and a report saying the installation may have
 * drifted, for each perturbation kind of the catalog
 * (docs/operations.md "Migrations": the run ends with the drift check): never an `ok` over a catalog that still departs from the
 * domain, a PUBLIC grant or an extra grant among them.
 */
export const privilegesTamperMigrated = programProperty({
	installs,
	focus: ["tamper", "migrate", "open-db", "drift"],
	steps: 4,
	required: tamperMigratedRequired,
	realities: drawnRealities,
	lead: tamperThenMigrate(tamperMigratedRequired),
	check: () => undefined,
	kept: [
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.8.0.1.0.2.0.0.0.1.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"row security enabled by hand on Doc, which the old installation already narrows, then a migration to one that narrows it no more: the migration's DISABLE ROW LEVEL SECURITY leaves Doc as the new installation states it, so the run ends ok, where the model kept the hand change standing and wanted the drift refused (STAMPRC5's red on d9a51ea25; the model's rowSecurityHealed)",
			since: "2026-11-25"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:3ffffff.9:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"row security enabled by hand on Org, which no role's entry narrows, and a migration that leaves it so: the drift check refuses the run, Org's row security the only fact that departs",
			since: "2026-11-25"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:3ffffff.1:2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				'education installed, a catalog tamper, then a migration whose roster AttendanceStatus leaves out "Present": the next installation\'s declared reads of the student\'s Attendance were drawn at "Present", which its own field still listed, and grizzle refused the read as MalformedDescription (STRANGER\'s red on 2978c439; invalid/migrations.ts withMembers)',
			since: "2026-11-30"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.2.0.0.0.0.0.0.7.2.0.2.2.0.0.1.2.2.1.3.3.3.6.0.0.3.2.2.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.2.0.0.0.0.0.1.0.8.0.1.0.1.0.1.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"row security forced by hand on Doc, which the old installation narrows, then a migration whose Structure creates alpha's key probe of viewClaimed again, its SQL body reading Doc: PostgreSQL's SQL validator rewrites the body as the function is created and refuses it under row security off (42501), where the model read no SQL function's body and wanted the drift refused (S-MODEL's red on 5c3bb1b5; compiled.ts statementRowSteps)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.1.6.3.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.b.0.1.0.5.0.2.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"UPDATE granted by hand on Doc's words to member, whose query entry holds UPDATE on Doc's owner alone, then a migration to an installation without member: member's column grant of UPDATE goes, so the migration's REVOKE UPDATE ON TABLE Doc takes every column's grant of it, the hand grant among them, and DROP ROLE member succeeds, so the run ends ok, where the model judged each column's grant apart and wanted the DROP ROLE refused, the migration drifted (S-ISO's red on 7bfb8630; the model's tableRevoked)",
			since: "2026-12-08"
		},
		{
			token: ReplayToken(
				"test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:-:1.2.0.0.0.0.0.0.8.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.1.2.3.0.0.1.0.0.0.0.aii32.0.17j2b01.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.1.o0lqyf.0.o2xzy7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1n2uw8z"
			),
			reason:
				"a whole entry's view of Doc redefined by hand under editor, then a migration to an installation without editor that keeps the whole view of Doc (alpha holds Doc whole), refused at drift, then a migration to one with no whole view of Doc, whose folder drops it: the run ends ok, where the model read the redefined view again through editor's entry in the installation migrated from, found none and kept the hand change standing (the coordinator's red at main a91b07a2, seed 0x339cde6c case 446; the model's healedBy)",
			since: "2026-12-09"
		}
	],
	kills: [
		{
			file: "test/support/worlds/model/session/catalog.ts",
			original:
				'\t\tcase "trigger-disabled":\n\t\t\treturn t.object !== undefined && rewritten(from, to, t.object)\n\t}\n}\n',
			replacement:
				'\t\tcase "trigger-disabled":\n\t\t\treturn Option.exists(Option.fromUndefinedOr(perturbedObject(from, p)), (o) => rewritten(from, to, o))\n\t}\n}\n',
			why: "The model reads the world object a standing perturbation changed again from each installation it migrates from (model/session/catalog.ts healedBy), so a whole entry's view redefined under a role a migration since dropped is no object of that installation, and a migration whose folder drops the view is wanted to end refusing the drift, where it ends ok; the property fails."
		},
		{
			file: "test/support/worlds/model/session/compiled.ts",
			original:
				'\t\t\treturn s.language === "sql" ? readsOf((t) => t.expr(s.body), relationOf) : []\n',
			replacement: "\t\t\treturn []\n",
			why: "The model reads no SQL function's body as the function is created (model/session/compiled.ts statementRowSteps), so a migration that creates a key probe over a table whose row security was forced by hand is wanted to end refusing the drift, where PostgreSQL's SQL validator refuses the probe's CREATE (42501) in Structure; the property fails."
		},
		{
			file: "packages/grizzle/src/adapter/admission/drift.ts",
			original:
				'\t\t\t\t\t\tC.caseWhen(\n\t\t\t\t\t\t\t[{ when: c.col("relrowsecurity"), result: C.text("enabled") }],\n\t\t\t\t\t\t\tC.text("disabled")\n\t\t\t\t\t\t),\n',
			replacement: '\t\t\t\t\t\tC.text("disabled"),\n',
			why: "The drift check reads no table's relrowsecurity (adapter/admission/drift.ts), so a table's row security enabled or disabled by hand is no fact that departs, and a migrate over it ends ok; the property fails."
		},
		{
			file: "packages/grizzle/src/adapter/migrate/errors.ts",
			original: "\tif (catalogDeparted.has(failure.sqlstate)) {\n",
			replacement: "\tif (catalogDeparted.has(sqlstates.internalError)) {\n",
			why: "A migration statement over an object the catalog lacks is reported as any failed statement, its fix to edit the file, never that the installation may have drifted, so the operator of a migrate whose folder drops a policy dropped by hand (42704) is never pointed at grizzle drift."
		},
		{
			file: "test/support/worlds/model/rosters.ts",
			original: "\trosterIn(base, closed).members\n",
			replacement:
				"\tstaleCopies.getOrInsertComputed(closed, () => rosterIn(base, closed).members)\nconst staleCopies = new Map<string, Arr.NonEmptyReadonlyArray<string>>()\n",
			why: "A roster's members are read from a copy kept by the roster's name, the first version's, as each field of its handles carried one (model/rosters.ts rosterMembers): after a migration whose AttendanceStatus leaves out \"Present\", the next installation's declared get read of the student's Attendance is drawn at \"Present\", which grizzle refuses as MalformedDescription, and the migration dies realizing the student's reads."
		},
		{
			file: "test/support/worlds/model/session/catalog.ts",
			original:
				"\t(holdsTable(from, role, relation, privilege) && !holdsTable(to, role, relation, privilege)) ||\n\t(heldColumns(from, role, relation, privilege).length > 0 &&\n\t\tcolumnGrantChanged(from, to, role, relation, privilege))\n",
			replacement:
				"\tholdsTable(from, role, relation, privilege) && !holdsTable(to, role, relation, privilege)\n",
			why: "The model's REVOKE of a privilege on a table runs only where the table's privilege goes (model/session/catalog.ts tableRevoked), never where a column grant of it changes, so a column grant made by hand beside a role's column grant of the privilege on other columns is wanted to stop the DROP ROLE of a migration that drops the role, where the migration's REVOKE ON TABLE of the role's column grant takes it and the run ends ok; the property fails."
		}
	]
})
