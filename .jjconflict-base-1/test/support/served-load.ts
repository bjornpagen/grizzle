/**
 * A loaded member's load file as a test reads it: the installed template's compile of each loaded member's load
 * (engine load/compile.ts InstalledLoad, Installation `loads`), projected as `grizzle generate` projects it beside the
 * login's served file (adapter/served/project.ts loadFilesOf), its text read back as a runner reads the committed file
 * (engine load/json.ts loadFile), so a test runs the file a deployment reads.
 */
import { Array as Arr, type Effect } from "effect"
import { type ServedRefusal, servedCompiler } from "#adapter/public/compile.ts"
import type { ServedLoad } from "#compiler/load/served.ts"
import type { AnyLogin } from "#compiler/public/schema.ts"
import type { AnyWorkload } from "#compiler/types/db/workload.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"

/**
 * The load file of each loaded member of `login` with `workloads` (its own, `login.workload`, for the file generate
 * writes), over the installation `installed` migrated with them, in the login's roles' order.
 */
export const servedLoadsOf = (
	installed: Installed,
	login: AnyLogin,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<ReadonlyArray<ServedLoad>, ServedRefusal> =>
	servedCompiler(login, snapshotValue(installed.snapshot, installed.installation)).servedLoadsOf(
		workloads,
		Arr.filter(installed.installation.loads, (load) => load.login === login.name)
	)
