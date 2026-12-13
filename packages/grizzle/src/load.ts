/**
 * @bjornpagen/grizzle/load, read as gLoad: a loaded member's documents applied in sets by a login of the installation
 * (adapter/load/run.ts): `openLoad`, a login's load session over the Db config its Db layer reads, on the machine this
 * process runs on (cli/machine.ts loadMachine); `apply`, the documents of a load file (`loadFile`, ServedLoad) through
 * it, each document's verdict and each apply's report (LoadOutcome); and the ways a load stops (LoadFailed, LoadStale,
 * LoadLost, LoadDefect, LoadIngestDied, LoadLocksShort). It stands apart from @bjornpagen/grizzle/deploy, whose
 * commands over the committed files load no compiler, as a login's Db entry does.
 */
export { openLoad } from "#cli/load.ts"
export { loadMachine } from "#cli/machine.ts"
export {
	apply,
	type LoadApplyEnd,
	type LoadApplyReport,
	LoadDefect,
	type LoadDocuments,
	LoadFailed,
	LoadIngestDied,
	LoadLost,
	type LoadMachine,
	type LoadOutcome,
	type LoadSession,
	LoadStale,
	type LoadVerdict
} from "#adapter/load/run.ts"
export { LoadLocksShort } from "#adapter/load/size.ts"
export type { FactsOf, LoadBindRefusal } from "#adapter/load/bind.ts"
export { loadFile, type ServedLoad } from "#compiler/plan/load.ts"
