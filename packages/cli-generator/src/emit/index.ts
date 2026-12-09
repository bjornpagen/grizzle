import { Array as Arr, Effect, Order, Record } from "effect"
import type { FileSystem, Path } from "effect"
import type { RootShape } from "#emit/cli.ts"
import { emitEntryFiles } from "#emit/entry.ts"
import { emitPackageFiles } from "#emit/package.ts"
import type { EmittedFile } from "#emit/package.ts"
import type { PrinterError } from "#emit/printer.ts"
import { emitReadme } from "#emit/readme.ts"
import type { ReadmeInput } from "#emit/readme.ts"
import { runtimeSources } from "#emit/runtime.ts"

const byPath = Order.mapInput(Order.String, (file: EmittedFile) => file.path)

/**
 * Emits the package scaffold (design 4.1, 4.2, 4.3): `package.json` and both tsconfigs,
 * `src/bin.ts` and `src/main.ts`, `README.md`, and the runtime's sources verbatim under `src/`, sorted by path. Refusal
 * diagnostics only shape the README's summary; they never fail the scaffold. `root` is the shape of
 * the root the `cli/` layer emitted, which `main.ts` runs. The `domain/`, `api/` and `cli/` layers
 * are emitted by their own emitters.
 */
export const emitScaffold = (
	input: ReadmeInput & { readonly root: RootShape }
): Effect.Effect<readonly EmittedFile[], PrinterError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* emit() {
		const entryFiles = yield* emitEntryFiles(input.config, input.plan.certificates, input.root)
		const sources = yield* runtimeSources(input.config.package.name)
		const runtime = Arr.map(Record.toEntries(sources), ([key, content]) => ({
			content,
			path: `src/${key}`
		}))

		return Arr.sort(
			[...emitPackageFiles(input.config), ...entryFiles, emitReadme(input), ...runtime],
			byPath
		)
	})
