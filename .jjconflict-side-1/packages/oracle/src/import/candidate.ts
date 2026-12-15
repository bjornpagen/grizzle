import { targetOf } from "@bjornpagen/grizzle-engine"
import { Array as Arr, Effect, FileSystem } from "effect"
import { OracleError, RunBroken } from "#oracle/errors.ts"
import { importedModule } from "#oracle/import/desc.ts"
import { importedConfig } from "#oracle/import/run.ts"
import type { PreparedConfig, Side } from "#oracle/prepare.ts"
import { literal, quoted, shell } from "#oracle/process.ts"

/**
 * The candidate's command line over one imported installation, as text the oracle writes beside its configuration
 * (`oracle-grizzle.ts`): the candidate's own `grizzle` (packages/cli main.ts runCliWith, its packaged engine), its
 * project the configuration beside it whose installations are the compile inputs its roots' `<root>.desc` hold, never
 * a schema module run. Every command is the command line's own, so the candidate answers exactly as `grizzle` does.
 */
const driverText = (
	checkout: string,
	roots: ReadonlyArray<string>
): string => `import { readFileSync } from "node:fs"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect } from "effect"
import { decodeInput } from ${literal(`${checkout}/packages/schema/src/wire.ts`)}
import { packagedEngine } from ${literal(`${checkout}/packages/cli/src/engine.ts`)}
import { runCliWith } from ${literal(`${checkout}/packages/cli/src/main.ts`)}
import { describedProject } from ${literal(`${checkout}/packages/cli/src/project.ts`)}

const described = [${Arr.join(
	Arr.map(roots, (root) => literal(`./${root}.desc`)),
	", "
)}].map((file) => {
	const text = readFileSync(new URL(file, import.meta.url), "utf8")
	const decoded = decodeInput(text)
	if (decoded.kind !== "decoded") throw new Error("oracle: " + file + " does not read: " + decoded.refusal.path + " " + decoded.refusal.message)
	return { input: decoded.input, text }
})
process.exitCode = await Effect.runPromise(
	runCliWith(process.argv.slice(2), process.cwd(), packagedEngine(process.platform, process.arch), (file) => describedProject(file, described)).pipe(
		Effect.provide(NodeServices.layer)
	)
)
`

/** The configuration of a project of imported installations: each root's module, the plan-advice switch off, the cluster's owner installing. */
const configText = (roots: ReadonlyArray<string>): string => `export default {
	modules: [${Arr.join(
		Arr.map(roots, (root) => literal(importedModule(root))),
		", "
	)}],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
}
`

/**
 * An entry prepared for a v2 candidate from the reference's preparation of it: the candidate's checkout copied into the
 * run, its engine built (compiler/test/engine.sh, the gate's package builds, content-addressed) and packed for this
 * machine's target, and each reference configuration imported (import/run.ts importedConfig) into a project of its own under
 * `oracle-imported/`, an installation per root: its configuration, its compile inputs and the candidate's command line
 * over them (driverText), so
 * both sides compile, migrate and serve the same entry; each keeps the reference configuration's label, which pairs it.
 */
export const prepareImported = Effect.fn("prepareImported")(function* (
	run: string,
	side: Side,
	references: ReadonlyArray<PreparedConfig>
) {
	const fs = yield* FileSystem.FileSystem
	const work = `${run}/${side.role}/checkout`
	const target = targetOf(process.platform, process.arch)
	if (target.kind === "unsupported") {
		return yield* new OracleError({
			reason: new RunBroken({ detail: `no engine target for ${target.platform}-${target.arch}` })
		})
	}
	yield* shell(
		`prepare the imported entry for the ${side.role}`,
		`mkdir -p ${quoted(`${run}/${side.role}`)}
cp -a --reflink=auto ${quoted(side.checkout)} ${quoted(work)}
cd ${quoted(work)}
compiler/test/engine.sh >&2
node scripts/dev/pack-engine.ts ${target.target} compiler/compile/build/exec grizzle-compile >&2`,
		{ cwd: run, env: {} }
	)
	return yield* Effect.forEach(references, (reference, index) =>
		Effect.gen(function* () {
			const imports = yield* importedConfig(run, reference)
			const roots = Arr.map(imports, ({ imported }) => imported.input.description.root)
			const dir = `${work}/oracle-imported/${String(index)}`
			yield* fs.makeDirectory(dir, { recursive: true })
			yield* Effect.forEach(imports, ({ imported, text }) =>
				fs.writeFileString(`${dir}/${imported.input.description.root}.desc`, text)
			)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(roots))
			yield* fs.writeFileString(`${dir}/oracle-grizzle.ts`, driverText(work, roots))
			const config: PreparedConfig = {
				label: reference.label,
				dir,
				file: "grizzle.config.ts",
				migrations: `${dir}/migrations`,
				bin: `${dir}/oracle-grizzle.ts`,
				grizzle: work
			}
			return config
		})
	)
})
