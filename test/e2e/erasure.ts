/**
 * The erasure's phases (CUTOVER-3 T2), last in the run: for each consumer, what `grizzle generate` wrote is specialized
 * code (scripts/boundary/lint.ts over every generated module), and the application runs with no grizzle package in its
 * closure. The erased project is a second fresh directory that never held a grizzle package: the consumer's program
 * and generated modules copied in, Effect, pg, TypeScript and their types installed, nothing else. It must type-check
 * and answer the consumer's read with exactly the bytes the installed consumer answers, under Node's permission model
 * confined to that directory. A refusal after the packages are gone is not erasure: only the same answer is.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { isObject, jsonObject, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, FileSystem, Path, String as Str } from "effect"
import { lintGenerated } from "#scripts/boundary/lint.ts"
import {
	at,
	type Consumer,
	consumerCommand,
	consumerOf,
	fail,
	oneLine,
	type Phase,
	type Run,
	type Services,
	stringMember,
	succeed
} from "#test/e2e/harness.ts"

/** A file `grizzle generate` writes: a module (`.g.js`) or its declarations (`.g.d.ts`). */
const isGenerated = (file: string): boolean =>
	Str.endsWith(".g.js")(file) || Str.endsWith(".g.d.ts")(file)

/** The packages an erased application installs: the host's transport, its Effect, and the checker with their types. */
const HOST_PACKAGES: ReadonlyArray<string> = [
	"effect",
	"pg",
	"@types/node",
	"@types/pg",
	"typescript"
]

/** The generated files of a consumer's directory, by name. */
const generatedOf = (
	consumer: Consumer
): Effect.Effect<ReadonlyArray<string>, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs
			.readDirectory(consumer.dir)
			.pipe(Effect.catch((e) => fail(`${consumer.dir} does not read: ${e.message}`)))
		const generated = Arr.filter(entries, isGenerated)
		return Arr.isArrayNonEmpty(generated)
			? generated
			: yield* fail(`${consumer.dir} holds no generated module`)
	})

/** The lint over a consumer's generated modules, as a phase. */
const lintPhase = (run: Run, name: string, consumer: Consumer, need: string): Phase => ({
	name,
	setup: false,
	needs: [need],
	body: Effect.gen(function* () {
		const generated = yield* generatedOf(consumer)
		const files = Arr.filter(generated, (f) => Str.endsWith(".g.js")(f))
		const findings = yield* Effect.try({
			try: () =>
				lintGenerated(
					run.repo,
					Arr.map(files, (f) => `${consumer.dir}/${f}`)
				),
			catch: (e) =>
				DevtoolFailure.make({
					detail: `the erasure lint did not run: ${String(e)}`
				})
		})
		if (!Arr.isReadonlyArrayNonEmpty(findings)) {
			return `${files.length} generated modules are specialized code (erasure lint: no finding)`
		}
		const lines = Arr.map(findings, (f) => `${f.rule} ${f.file}:${f.line} ${f.message}`)
		const fs = yield* FileSystem.FileSystem
		yield* fs
			.writeFileString(`${run.logs}/${name}.log`, `${Arr.join(lines, "\n")}\n`, { flag: "a" })
			.pipe(Effect.catch((e) => fail(`${name}.log could not be written: ${e.message}`)))
		const byRule = Arr.dedupe(Arr.map(findings, (f) => f.rule))
		return yield* fail(
			`${findings.length} findings (${Arr.join(
				Arr.map(byRule, (r) => `${r} ${Arr.filter(findings, (f) => f.rule === r).length}`),
				", "
			)}) over ${files.length} generated modules; each in logs/${name}.log`
		)
	})
})

/**
 * The erased project of a consumer, `<run>/erased-<name>`: refused when any ancestor holds node_modules (Node and tsc
 * would resolve a package from it), then the consumer's program, tsconfig and generated files copied in and the host
 * packages installed at the versions the consumer installed.
 */
const erasedProject = (
	run: Run,
	phase: string,
	consumer: Consumer,
	name: string
): Effect.Effect<Consumer, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const io = (what: string) => (e: { readonly message: string }) => fail(`${what}: ${e.message}`)
		const dir = `${run.dir}/erased-${name}`
		yield* fs.remove(dir, { recursive: true, force: true }).pipe(Effect.catch(io(dir)))
		yield* fs.makeDirectory(dir, { recursive: true }).pipe(Effect.catch(io(dir)))
		const real = yield* fs.realPath(dir).pipe(Effect.catch(io(dir)))
		for (let up = path.dirname(real); ; up = path.dirname(up)) {
			if (yield* fs.exists(`${up}/node_modules`).pipe(Effect.orElseSucceed(() => true))) {
				return yield* fail(
					`${up} holds node_modules, so the erased project could resolve a package from it; run the e2e elsewhere`
				)
			}
			if (path.dirname(up) === up) {
				break
			}
		}
		const manifest = yield* fs
			.readFileString(`${consumer.dir}/package.json`)
			.pipe(Effect.catch(io(`${consumer.dir}/package.json`)))
		const read = readJson(manifest)
		const dependencies =
			read.tag === "Read" && isObject(read.value)
				? read.value.members.get("dependencies")
				: undefined
		const versionOf = (pkg: string) => {
			const version = dependencies === undefined ? undefined : stringMember(dependencies, pkg)
			return version === undefined
				? fail(`the consumer's package.json installs no ${pkg}`)
				: Effect.succeed([pkg, version] as const)
		}
		const host = yield* Effect.forEach(HOST_PACKAGES, versionOf)
		yield* fs
			.writeFileString(
				`${real}/package.json`,
				`${writeJson(
					jsonObject([
						["name", `erased-${name}`],
						["private", true],
						["type", "module"],
						["dependencies", jsonObject(host)]
					])
				)}\n`
			)
			.pipe(Effect.catch(io("package.json")))
		const files = ["main.ts", "tsconfig.json", ...(yield* generatedOf(consumer))]
		yield* Effect.forEach(files, (f) =>
			fs.copyFile(`${consumer.dir}/${f}`, `${real}/${f}`).pipe(Effect.catch(io(f)))
		)
		const erased: Consumer = { dir: real, database: consumer.database }
		yield* succeed(run, phase, at(erased), "pnpm", ["install", "--prefer-offline"])
		return erased
	})

/**
 * A consumer's read answered with no grizzle package: the installed consumer answers it, then the erased project
 * type-checks and answers it byte for byte, its Node confined to its own directory (reads) and the database (net).
 */
const erasedPhase = (
	run: Run,
	name: string,
	consumer: Consumer,
	label: string,
	read: ReadonlyArray<string>,
	need: string
): Phase => ({
	name,
	setup: false,
	needs: [need],
	body: Effect.gen(function* () {
		const installed = yield* consumerCommand(run, name, consumer, read)
		const erased = yield* erasedProject(run, name, consumer, label)
		yield* succeed(run, name, at(erased), `${erased.dir}/node_modules/.bin/tsc`, [
			"-p",
			"tsconfig.json"
		])
		const ran = yield* succeed(run, name, at(erased), "node", [
			"--permission",
			`--allow-fs-read=${erased.dir}`,
			"--allow-net",
			"main.ts",
			...read
		])
		return ran.stdout === installed.stdout
			? `with no grizzle package installed, main.ts and the generated modules type-check and \`${Arr.join(read, " ")}\` answers the installed consumer's ${installed.stdout.length} bytes exactly`
			: yield* fail(
					`the erased project answered ${oneLine(ran.stdout)}, the installed consumer ${oneLine(installed.stdout)}`
				)
	})
})

/** The erasure's phases of a run: each consumer's lint after its last generate, its erased run after its last phase. */
export const erasurePhases = (run: Run): ReadonlyArray<Phase> => {
	const shop = consumerOf(run, "shop")
	const blueprint = consumerOf(run, "blueprint")
	return [
		lintPhase(run, "erasure-lint", shop, "v2-generate"),
		lintPhase(run, "blueprint-erasure-lint", blueprint, "blueprint-generated-pair"),
		erasedPhase(run, "erased-read", shop, "shop", ["read"], "v2-write-refused"),
		erasedPhase(run, "blueprint-erased-read", blueprint, "blueprint", ["current"], "blueprint-read")
	]
}
