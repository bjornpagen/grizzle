/**
 * The command line's entry point. The bin (packages/grizzle/src/cli/bin.ts) runs the command line; main.ts, the module
 * it loads, run as the program itself refuses and runs nothing, where since 06ac8e5d5 it defined the command line and
 * exited 0, so a script that ran it read every command as having succeeded.
 *
 * Oracle: the command line's specification for its entry points: main.ts run as the program exits 2 naming the bin, its
 * one line on stderr and nothing on stdout, and the bin answers each command line with the command line's own report,
 * never main.ts's refusal and never nothing.
 *
 * The usage is the bin's alone: a command line that asks for it (no argument, or `--help` or `-h` anywhere) prints the
 * usage and loads the bin, the usage module and the engine's usage facade over its one module of constants, and nothing
 * else, where it loaded the whole command line and the engine (967 modules, 3.1 s of CPU). Oracle: the bin's module
 * set as cli/usage.ts and engine plan/usage.ts state it, read off a load hook in the child (test/support/load-probe.ts), and the
 * usage as the command line prints it.
 *
 * A command over the committed files alone, `names` and the four that connect, loads its command's module and none of
 * the compiler: neither the configuration's installations nor any module of the engine's analysis or lowering, where
 * every command loaded the whole compiler and every schema of the configuration (qti-pie's migrate spent 6.3 s of CPU
 * before its first statement), and from 48c44406a the lock demand read a level's schema through the declared diff
 * (deploy/diff/declared.ts), which loaded 55 modules of the compiler on every such command, 519 of the packages where it
 * loads 375. Oracle: the architecture's committed zones (.fallowrc.json, entry.fixtures.ts committedZones), every zone a
 * module these commands load lies in but the command line's entry (cli-entry). Each committed zone's rule allows by
 * value only committed zones, so no module these commands load can import a module of the compiler even in one step:
 * fallow's architecture check refuses the import. And each command loads modules of the committed zones and the entry
 * alone, every module the committed-<zone>s and the entry name among them, read off the same load hook.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { helpText } from "#cli/usage.ts"
import {
	commandLineEntry,
	committedZoneGen,
	deployLineGen,
	entryCaseGen,
	helpLineGen,
	isCommittedPart,
	isCommittedZone,
	mainRefusal,
	probedBin,
	probedDeploy,
	runEntry,
	usageModules
} from "#test/unit/cli/entry.fixtures.ts"
import { packageSources, rulesOf, zoneOf, zonesOf } from "#test/unit/entry/dsl.fixtures.ts"

/**
 * main.ts run as the program exits 2 naming the bin and runs nothing, and the bin runs the command line, so no entry
 * point exits 0 having done nothing.
 */
export const mainTsRunAsTheProgramExits2NamingTheBinAndTheBinRunsTheCommandLineSoNoEntryPointExits0HavingDoneNothing =
	property.exhaust(finite(entryCaseGen), {
		box: "the bin and main.ts, each over no arguments, the help, generate, check and migrate of a missing configuration file, and an unknown command",
		needs: { checkout: Checkout.dir },
		situations: [],
		check:
			(resources) =>
			([entry, argv]) =>
				Effect.gen(function* () {
					const checkout = yield* resources.checkout
					const ran = yield* runEntry(checkout, entry, argv)
					const line = `${entry} ${Arr.join(argv, " ")}`
					if (entry === "main.ts") {
						assert.deepEqual(ran, { status: 2, stdout: "", stderr: mainRefusal }, line)
						return
					}
					assert.ok(
						!Str.includes(mainRefusal)(ran.stderr),
						`${line} printed main.ts's refusal:\n${ran.stderr}`
					)
					assert.ok(
						ran.status === 0 ? ran.stdout !== "" : ran.stderr !== "",
						`${line} exited ${ran.status} having said nothing`
					)
				}),
		oracle: {
			kind: "specification",
			name: "main.ts refuses as the program, exit 2 naming the bin, and the bin answers with the command line's report"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/main.ts",
				original: "if (import.meta.main) {\n\trefuseAsProgram()\n}",
				replacement: "",
				why: "main.ts run as the program defines the command line and exits 0 having done nothing, as it did since 06ac8e5d5; the entry point search fails."
			},
			{
				file: "packages/grizzle/src/cli/main.ts",
				original: "if (import.meta.main) {",
				replacement: "if (true) {",
				why: "main.ts refuses wherever it loads, under the bin too, which then prints the refusal beside its own report; the entry point search fails."
			}
		]
	})

/** The usage loads the bin, the usage and the engine's usage facade alone, and prints the usage the command line prints. */
export const theUsageLoadsTheBinTheUsageAndTheEnginesUsageFacadeAloneAndPrintsTheUsageTheCommandLinePrints =
	property.exhaust(finite(helpLineGen), {
		box: "no argument, --help and -h alone, and each after a command, a known one and an unknown one",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (argv) =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const ran = yield* probedBin(checkout, argv)
				const line = `bin.ts ${Arr.join(argv, " ")}`
				assert.deepEqual(
					{ status: ran.status, stdout: ran.stdout, stderr: ran.stderr },
					{ status: 0, stdout: `${helpText}\n`, stderr: "" },
					line
				)
				assert.deepEqual<ReadonlyArray<string>>(
					ran.loaded,
					usageModules,
					`${line} loads the usage alone`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the usage's modules as cli/usage.ts and engine plan/usage.ts state them, and the usage the command line prints"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/bin.ts",
				original:
					"const usageAlone: boolean = import.meta.main && helpAsked(process.argv.slice(argumentsStart))",
				replacement: "const usageAlone: boolean = false",
				why: "The usage loads the whole command line and the engine: grizzle --help spent 3.1 s of CPU on 967 modules before it printed."
			},
			{
				file: "packages/grizzle/src/cli/usage.ts",
				original: 'import { fileNameMaxBytes } from "#compiler/plan/usage.ts"',
				replacement:
					'import "#compiler/plan/migrate.ts"\nimport { fileNameMaxBytes } from "#compiler/plan/usage.ts"',
				why: "The usage loads the commands' facade (plan/migrate.ts) beside its name bound, which loads the committed files' readers, the ledger's decision and the lock demand beneath it."
			}
		]
	})

/**
 * A command over the committed files alone loads its command's module and none of the compiler: modules of the committed
 * zones and the command line's entry alone, every module the committed-<zone>s and the entry name among them, and never
 * the configuration's installations.
 */
export const aCommandOverTheCommittedFilesAloneLoadsNoneOfTheCompilerAndNeverImportsTheInstallations =
	property.exhaust(finite(deployLineGen), {
		box: "names, migrate, drift, roles and uninstall, each over a configuration of an empty migrations directory",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (argv) =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const zones = yield* zonesOf(checkout)
				const ran = yield* probedDeploy(checkout, argv)
				const line = `bin.ts ${Arr.join(argv, " ")}`
				assert.ok(
					Arr.contains(ran.loaded, "packages/grizzle/src/cli/migrate.ts"),
					`${line} reached its command:\n${ran.stderr}`
				)
				const ours = Arr.filter(ran.loaded, Str.startsWith("packages/"))
				assert.deepEqual(
					Arr.flatMap(ours, (file) => {
						const zone = zoneOf(zones, file)
						return isCommittedZone(zone) || zone === commandLineEntry ? [] : [`${file} (${zone})`]
					}),
					[],
					`${line} loads a module outside the committed zones and the command line's entry`
				)
				const sources = yield* packageSources(checkout)
				const named = Arr.filter(sources, (file) => {
					const zone = zoneOf(zones, file)
					return isCommittedPart(zone) || zone === commandLineEntry
				})
				assert.deepEqual(
					Arr.difference(named, ours),
					[],
					`${line} loads every module the committed-<zone>s and the command line's entry name`
				)
				assert.ok(!ran.installations, `${line} imported the installations`)
			}),
		oracle: {
			kind: "specification",
			name: "the architecture's committed zones (.fallowrc.json, entry.fixtures.ts committedZones) and the command line's entry (cli-entry)"
		},
		kept: [],
		kills: [
			{
				file: ".fallowrc.json",
				original: "files-check,migrate,names",
				replacement: "files-check,locks,migrate,names",
				why: "A committed zone names a module no command over the committed files loads, the lock report of the public locks entry (cli/locks.ts), as 765833e3 placed it: the zone claims what the commands load, and they load less."
			},
			{
				file: "packages/grizzle/src/cli/refusals.ts",
				original: 'import { formatRefusal, servedFileFix } from "#compiler/plan/migrate.ts"',
				replacement: 'import { formatRefusal, servedFileFix } from "#compiler/plan/common.ts"',
				why: "The refusal table reads its texts through the engine's compiling facade, which loads the analysis beneath it on every command."
			},
			{
				file: "packages/grizzle/src/cli/errors.ts",
				original:
					'\trefusalSite,\n\tsiteText,\n\tsnapshotFileName\n} from "#compiler/plan/migrate.ts"',
				replacement:
					'\tsnapshotFileName\n} from "#compiler/plan/migrate.ts"\nimport { refusalSite, siteText } from "#compiler/plan/common.ts"',
				why: "The command line's errors read a refusal's site and its text through the engine's compiling facade, which loads the analysis and the lowering beneath it on every command."
			},
			{
				file: "packages/grizzle/src/cli/run.ts",
				original: 'Effect.promise(() => import("#cli/migrate.ts"))',
				replacement:
					'Effect.promise(() => import("#cli/compile-commands.ts").then(() => import("#cli/migrate.ts")))',
				why: "A command over the committed files loads generate's module graph beside its own, the compiler with it."
			},
			{
				file: "packages/grizzle/src/cli/migrate.ts",
				original: '\tswitch (command.kind) {\n\t\tcase "names":\n',
				replacement:
					'\tyield* Effect.promise(() => config.installations())\n\tswitch (command.kind) {\n\t\tcase "names":\n',
				why: "A command over the committed files imports the configuration's installations, every schema with them, as every command did."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'import { type InstallationState, levelSchemaOf } from "#compiler/deploy/snapshot/types.ts"',
				replacement:
					'import { type InstallationState, levelSchemaOf } from "#compiler/deploy/snapshot/types.ts"\nimport "#compiler/deploy/diff/declared.ts"',
				why: "The lock demand loads the declared diff again, as it did from 48c44406a, which read a level's schema through it: every command over the committed files loads the draft's renames and 55 modules of the compiler beneath them."
			},
			{
				file: ".fallowrc.json",
				original: '\t\t\t\t\t"packages/engine/src/deploy/locks/**",\n',
				replacement: "",
				why: "A migration's lock demand is deploy's again, whose rule allows the compiler by value: the commands load modules of a zone outside the committed ones."
			}
		]
	})

/**
 * Each committed zone has a rule, and it allows by value only committed zones: the committed zones are closed under every
 * import fallow admits, so no module a command over the committed files loads reaches another zone's in one step or in
 * many.
 */
export const eachCommittedZoneAllowsByValueOnlyCommittedZones = property.exhaust(
	finite(committedZoneGen),
	{
		box: "every committed zone of .fallowrc.json",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (zone) =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const rules = yield* rulesOf(checkout)
				const rule = Arr.findFirst(rules, (r) => r.from === zone)
				assert.ok(Option.isSome(rule), `${zone} has a rule`)
				assert.deepEqual(
					rule.pipe(
						Option.match({ onNone: (): ReadonlyArray<string> => [], onSome: (r) => r.allow }),
						Arr.filter((allowed) => !isCommittedZone(allowed))
					),
					[],
					`${zone} allows a value import of a zone outside the committed ones`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the architecture's committed zones (.fallowrc.json, entry.fixtures.ts committedZones)"
		},
		kept: [],
		kills: [
			{
				file: ".fallowrc.json",
				original: '"from": "committed-install",\n\t\t\t\t"allow": [\n\t\t\t\t\t"browser-core",',
				replacement:
					'"from": "committed-install",\n\t\t\t\t"allow": [\n\t\t\t\t\t"browser-core",\n\t\t\t\t\t"install",',
				why: "committed-install allows install by value: the lock demand may import the declared diff again, as 48c44406a did, and the compiler beneath it in one step."
			}
		]
	}
)
