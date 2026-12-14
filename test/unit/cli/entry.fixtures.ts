/** What the properties of entry.test.ts read: its space and the run of one entry point. */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { noLockWaitArgs } from "#test/support/migrate/lock-wait.ts"
import { hardenedNode, probedRun, probedRunIn, run } from "#test/support/process.ts"

/** The command line's two modules a script may run: the bin, its entry point, and the module the bin loads. */
type Entry = "bin.ts" | "main.ts"

/**
 * The command lines a case runs: none, the help, each command over a configuration file the directory does not hold,
 * which the command line refuses before it opens any connection, and a command it does not have.
 */
const commandLines: Arr.NonEmptyReadonlyArray<ReadonlyArray<string>> = [
	[],
	["--help"],
	["generate", "grizzle.config.ts"],
	["check", "grizzle.config.ts"],
	["migrate", "grizzle.config.ts", "--lock-wait", "0"],
	["frobnicate"]
]

/** Each entry point over each command line. */
export const entryCaseGen: Gen<readonly [Entry, ReadonlyArray<string>]> = (source) =>
	[
		source.draw(element(["bin.ts", "main.ts"] as const)),
		source.draw(element(commandLines))
	] as const

/** What main.ts says, run as the program, before it exits 2. */
export const mainRefusal = "grizzle: run src/cli/bin.ts (the package bin), not main.ts\n"

/** `entry` of the checkout at `checkout` run under hardened Node over `argv`, in an empty directory of its own. */
export const runEntry = (checkout: string, entry: Entry, argv: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-entry-" })
			return yield* run(
				process.execPath,
				[...hardenedNode, `${checkout}/packages/grizzle/src/cli/${entry}`, ...argv],
				{ cwd, env: {} }
			)
		})
	)

/** What comes before a help flag: nothing, a command of the command line with its configuration file, or one it does
 * not have. */
const beforeHelp: Arr.NonEmptyReadonlyArray<ReadonlyArray<string>> = [
	[],
	["check", "grizzle.config.ts"],
	["frobnicate"]
]

/**
 * A command line that asks for the usage alone (cli/usage.ts helpAsked): none, or `--help` or `-h` alone or after a
 * command and its arguments.
 */
export const helpLineGen: Gen<ReadonlyArray<string>> = (source) =>
	source.draw(boolean)
		? [...source.draw(element(beforeHelp)), source.draw(element(["--help", "-h"] as const))]
		: []

/**
 * Every module the usage loads, by its path in the checkout, in code point order: the bin, the usage it answers alone,
 * and the engine's usage facade with the one module of constants it re-exports. Nothing of the command line (main.ts,
 * run.ts, args.ts) and nothing else of the engine.
 */
export const usageModules: ReadonlyArray<string> = Arr.sort(
	[
		"packages/engine/src/deploy/ledger/layout.ts",
		"packages/engine/src/plan/usage.ts",
		"packages/grizzle/src/cli/bin.ts",
		"packages/grizzle/src/cli/usage.ts"
	],
	Order.String
)

/**
 * The bin of the checkout at `checkout` run over `argv` as runEntry runs it, with test/support/load-probe.ts imported
 * before it (probedRun): its exit status, its stdout, its stderr but the probe's line, and the path in the checkout of
 * every file module it loaded, in code point order. A module it loads from outside the checkout, a dependency, fails
 * the case.
 */
export const probedBin = (checkout: string, argv: ReadonlyArray<string>) =>
	Effect.map(probedRun(checkout, "packages/grizzle/src/cli/bin.ts", argv), (ran) => {
		assert.deepEqual(ran.outside, [], "every module it loads is the checkout's")
		return ran
	})

/**
 * The commands that read only the committed migrations directory (cli/migrate.ts deployCommand), each over the
 * configuration file probedDeploy writes: names, which connects nowhere, and the six that connect, each refused at
 * the configuration's connection, which throws, once its command's module is loaded.
 */
export const deployLineGen: Gen<ReadonlyArray<string>> = (source) => {
	const command = source.draw(
		element([
			"names",
			"migrate",
			"drift",
			"vacuum-analyze",
			"reindex",
			"roles",
			"uninstall"
		] as const)
	)
	return [command, "grizzle.config.ts", ...noLockWaitArgs(command)]
}

/** The installations module probedDeploy's configuration names, which throws as it loads: no command here may load it. */
const installationsFile = "installations.ts"

/**
 * The committed zones, in code point order: every zone of .fallowrc.json a module the commands over the committed files
 * load lies in, but the command line's entry (commandLineEntry). Each committed-<zone> is the part of <zone> they load:
 * the commands' facade (plan/migrate.ts), a migration's lock demand, the ledger's decision, the readers of the committed
 * snapshot, manifest and folders, the shell's migration, drift and role readers, and the commands' own modules. Beside
 * them are the zones they share with the authoring entry, which the configuration file imports (the dsl-<zone>s,
 * browser-core, credential, values, grizzle-text), with the runtime (the runtime's and the shell's runtime and decode
 * sites, the served file's readers, the codecs, live and its model, wire and served members, the core, the IR and the
 * scalars), the OpenAPI document's names the committed files' layout reads (openapi and the facades it reads), and the
 * SQL a migration's statements are read and printed by (sql, sql-printer). None is the compiler's: no schema, check,
 * analysis, laws, logical, query, lower, write, physical, deploy, program, plan or install zone, but the committed-<zone>
 * part of five of them.
 */
const committedZones = [
	"adapter-decode",
	"adapter-runtime",
	"browser-core",
	"codec",
	"committed-adapter",
	"committed-adapter-install",
	"committed-cli",
	"committed-deploy",
	"committed-install",
	"committed-laws",
	"committed-physical",
	"committed-program",
	"core",
	"credential",
	"decode",
	"dsl-adapter",
	"dsl-allen",
	"dsl-core",
	"dsl-engine-index",
	"dsl-index",
	"dsl-ir",
	"dsl-program",
	"dsl-public",
	"dsl-query",
	"dsl-runtime",
	"dsl-scalar",
	"dsl-schema",
	"dsl-text",
	"dsl-text-language",
	"dsl-write",
	"grizzle-text",
	"ir",
	"live",
	"live-model",
	"live-served",
	"live-wire",
	"mcp-catalogue",
	"openapi",
	"openapi-document",
	"plan-client",
	"plan-decode",
	"plan-openapi",
	"plan-runtime",
	"reader",
	"runtime",
	"scalar",
	"served",
	"sql",
	"sql-printer",
	"sql-written",
	"values"
] as const

export const committedZoneGen: Gen<(typeof committedZones)[number]> = element(committedZones)

/** Whether `zone` is one of the committed zones. */
export const isCommittedZone = (zone: string): boolean =>
	Arr.some(committedZones, (z) => z === zone)

/**
 * The command line's entry, the bin, main.ts and run.ts: the one zone the commands over the committed files load that is
 * no committed zone, since run.ts loads generate's and check's module (cli/compile-commands.ts) by a dynamic import of
 * its own, as it loads theirs (cli/migrate.ts), and its rule allows cli for that import.
 */
export const commandLineEntry = "cli-entry"

/** Whether `zone` is a committed-<zone>, the part of <zone> the commands over the committed files load. */
export const isCommittedPart: (zone: string) => boolean = Str.startsWith("committed-")

/**
 * The bin of the checkout at `checkout` run over `argv` as probedBin runs it, in a directory holding a configuration
 * file, grizzle.config.ts, over an empty migrations directory, whose installations are a module that throws as it loads
 * and whose connection dies: what it loaded, as probedBin reads it, and whether it loaded the installations module.
 */
export const probedDeploy = (checkout: string, argv: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-deploy-" })
			yield* fs.makeDirectory(`${cwd}/migrations`)
			yield* fs.writeFileString(
				`${cwd}/${installationsFile}`,
				'throw new Error("the installations module loaded")\n'
			)
			yield* fs.writeFileString(
				`${cwd}/grizzle.config.ts`,
				Arr.join(
					[
						`import * as g from ${jsonText(`${checkout}/packages/grizzle/src/index.ts`)}`,
						`import { Effect } from ${jsonText(`${checkout}/packages/grizzle/node_modules/effect/dist/index.js`)}`,
						"export default g.defineConfig({",
						`\tinstallations: { app: () => import("./${installationsFile}") },`,
						'\tmigrations: "migrations",',
						"\trolePrefixBytes: 0,",
						'\tplanAdvice: "pinned",',
						'\tconnection: Effect.die(new Error("the probe connects nowhere"))',
						"})",
						""
					],
					"\n"
				)
			)
			const ran = yield* probedRunIn(cwd, checkout, "packages/grizzle/src/cli/bin.ts", argv)
			return {
				...ran,
				installations: Arr.some(ran.outside, Str.endsWith(`/${installationsFile}`))
			}
		})
	)
