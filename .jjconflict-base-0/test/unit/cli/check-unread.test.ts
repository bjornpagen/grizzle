/**
 * A committed login file `grizzle check` cannot read fails the check (TreeUnread), as a directory it cannot read does,
 * never a finding: check holds each login's committed served file, module, loader, declaration and OpenAPI document to
 * its compile by reading it (cli/check.ts loginFinding), and a file it cannot read is no file it could find stale. Where
 * the read's failure was caught with the compile's refusals, check reported an unreadable file as a login whose
 * workload does not compile, and stopped holding the other logins' files.
 *
 * Property, per case: the served shop's first draft (served.fixtures.ts config) generated, then the committed file of
 * one kind of its login made unreadable (its mode 0, so a read of it fails: EACCES); check is refused with TreeUnread
 * naming that path, and reports no finding. Oracle: specification, loginFinding's documented rule. Kill: the served files'
 * reads caught with the compile's refusals again.
 *
 * Features: none required.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Path, String as Str } from "effect"
import { type LoginFileKind, loginFileKinds, loginFiles } from "#cli/files.ts"
import { cliOver, configName, workspace } from "#test/support/pg/cli/support.ts"
import { config, login, schemaDir } from "#test/unit/cli/served.fixtures.ts"

/**
 * The kinds of file the served shop's login, listed plainly, has: every kind but the MCP catalogue, whose unreadable
 * case test/unit/cli/mcp-catalogue.test.ts holds.
 */
const plainKinds = Arr.filter(loginFileKinds, (kind) => kind !== "mcp")

/** A committed login file that check cannot read fails the check with TreeUnread, never a finding. */
export const aCommittedLoginFileCheckCannotReadFailsTheCheckWithTreeUnreadNeverAFinding =
	property.exhaust(
		finite((source) => Arr.getUnsafe(plainKinds, source.pick(0, plainKinds.length - 1))),
		{
			box: "each kind of the served shop's login's committed files, made unreadable",
			needs: {},
			situations: plainKinds,
			check: (_, c: Case<LoginFileKind>) => (kind: LoginFileKind) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(kind)
						const fs = yield* FileSystem.FileSystem
						const path = yield* Path.Path
						const ws = yield* workspace("check-unread")
						const generated = yield* cliOver(ws, config, ["generate", configName, "--name", "init"])
						assert.equal(generated.code, 0, `generate: ${generated.stderr}`)
						const file = path.join(ws, schemaDir, loginFiles[kind].path(login))
						yield* fs.chmod(file, 0)
						const checked = yield* cliOver(ws, config, ["check", configName])
						const report = checked.report
						assert.ok(
							report.outcome === "refused" &&
								report.refusal._tag === "CliError" &&
								report.refusal.reason._tag === "TreeUnread" &&
								Str.endsWith(loginFiles[kind].path(login))(report.refusal.reason.directory),
							`check is refused as TreeUnread at ${file}: ${checked.stdout}${checked.stderr}`
						)
					})
				),
			oracle: {
				kind: "specification",
				name: "loginFinding's documented rule: a file check cannot read fails it"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/cli/check.ts",
					original: "\t\tEffect.mapError(cliError)\n\t)\n\tif (Result.isFailure(served)) {",
					replacement:
						'\t\tEffect.catchTag("TreeUnread", (unread) => cliError(unread).pipe(Result.fail, Effect.succeed))\n\t)\n\tif (Result.isFailure(served)) {',
					why: "check catches an unreadable file with the compile's refusals, so it reports a login whose workload does not compile and holds no other login's files."
				}
			]
		}
	)
