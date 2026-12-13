/**
 * A load as a deploying program opens it (@bjornpagen/grizzle/deploy openLoad): a login's load session
 * (adapter/load/run.ts LoadSession) over one session of the login its Db config names, as its Db layer reads the same
 * config, on the machine this process runs on (cli/machine.ts loadMachine), closed with the scope.
 */
import { Effect, type FileSystem, type Path, type Scope } from "effect"
import type { OpenError } from "#adapter/errors/execution.ts"
import type { ConnectRefusal } from "#adapter/errors/failures.ts"
import {
	type LoadFailed,
	type LoadLost,
	type LoadSession,
	type LoadStale,
	openLoad as openLoadOn
} from "#adapter/load/run.ts"
import type { DbConfigShape } from "#adapter/types/layer.ts"
import type { CliError } from "#cli/errors.ts"
import { loadMachine } from "#cli/machine.ts"
import type { AnyLogin } from "#compiler/plan/common.ts"

/** A load session of the login `config` names, for the scope. */
export const openLoad = <L extends AnyLogin>(
	config: DbConfigShape<L>
): Effect.Effect<
	LoadSession,
	CliError | OpenError | ConnectRefusal | LoadFailed | LoadStale | LoadLost,
	FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
	Effect.gen(function* () {
		const machine = yield* loadMachine
		return yield* openLoadOn(config, machine)
	})
