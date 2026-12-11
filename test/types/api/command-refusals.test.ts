/**
 * A connecting command's refusal holds only a reason its command can raise (test/types/api/command-refusals.ts): each
 * command's stop (cli/report.ts MigrateStopped, DriftStopped, VacuumAnalyzeStopped, ReindexStopped, RolesStopped, UninstallStopped) over a
 * MigrateError of each reason alone compiles exactly where the command raises it, so no report pairs a command with an
 * outcome it cannot leave, a refused `grizzle roles` with "nothing was dropped" among them. Each command and reason is a cell of the box;
 * a batch's cells are one program. Oracle: the commands that raise each reason, as their code does.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { commandRefusalsBox } from "#test/types/api/command-refusals.dictionary.ts"
import { commandRefusalsProgram, raises } from "#test/types/api/command-refusals.ts"

/** Each command's stop holds exactly the reasons its command raises. */
export const commandRefusals = boxAgreement(finite(word(commandRefusalsBox)), {
	box: "every connecting command (migrate, drift, analyze, roles, uninstall) over every reason a MigrateError holds",
	situations: ["raised", "refused"],
	notes: (c) => [raises(c) ? "raised" : "refused"],
	program: commandRefusalsProgram,
	oracle: {
		kind: "specification",
		name: "the commands that raise each reason, as each command's deployment Effect does"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/migrate/errors.ts",
			original: "export type RolesReason = ConnectRefused | NamespaceUnread\n",
			replacement:
				"export type RolesReason = ConnectRefused | NamespaceUnread | UninstallRefused\n",
			why: "A refused grizzle roles may hold uninstall's refused transaction, so its report can say nothing was dropped of a listing that drops nothing."
		},
		{
			file: "packages/grizzle/src/adapter/migrate/errors.ts",
			original: "export type DriftReason = ConnectRefused | TargetReason | DriftCheckReason\n",
			replacement:
				"export type DriftReason = ConnectRefused | TargetReason | DriftCheckReason | LedgerUnread\n",
			why: "A refused grizzle drift may hold an apply's unread ledger, a stage drift never reaches."
		}
	]
})
