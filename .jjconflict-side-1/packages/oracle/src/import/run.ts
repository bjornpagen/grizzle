import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { OracleError, RunBroken } from "#oracle/errors.ts"
import type { Home } from "#oracle/home.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { type Imported, importDesc } from "#oracle/import/desc.ts"
=======
import { type Imported, importRoots } from "#oracle/import/desc.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { type Imported, importRoots } from "#oracle/import/desc.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { type Imported, importRoots } from "#oracle/import/desc.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { type Imported, importRoots } from "#oracle/import/desc.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { dumperText } from "#oracle/import/dump.ts"
import type { Gap } from "#oracle/import/read.ts"
import { parseJson } from "#oracle/json.ts"
import type { PreparedConfig, Side } from "#oracle/prepare.ts"
import { checked, hardened, quoted, run, shell } from "#oracle/process.ts"

/**
 * The stock Idris 2 the audit is built with, until idris-llvm's toolchain is done: C-CORE's build of idris-llvm's
 * pinned source, on its pinned Chez.
 */
const idris2 = (home: Home): string => `${home.user}/.cache/grizzle/research/C-CORE/idris2.sh`

/**
 * The audit driver of a candidate checkout, built once per commit under the oracle's directory: grizzle-core built
 * whole, grizzle-ir's checkers checked (Check.Access reaches Check.Schema and Check.Program), and the checkout's
 * packages/oracle/idris/Audit.idr compiled against both. Its path.
 */
export const auditDriver = Effect.fn("auditDriver")(function* (home: Home, candidate: Side) {
	const fs = yield* FileSystem.FileSystem
	const build = `${home.root}/idris/${candidate.commit}`
	const driver = `${build}/audit/exec/oracle-audit`
	if (yield* fs.exists(driver)) {
		return driver
	}
	const compiler = `${candidate.checkout}/compiler`
	yield* shell(
		`build the audit driver at ${candidate.commit}`,
		`rm -rf ${quoted(build)} && mkdir -p ${quoted(build)}
cd ${quoted(`${compiler}/core`)} && ${quoted(idris2(home))} --build-dir ${quoted(`${build}/core`)} --build grizzle-core.ipkg
export IDRIS2_PATH=${quoted(`${build}/core/ttc`)}
cd ${quoted(`${compiler}/ir`)} && ${quoted(idris2(home))} --total --source-dir src --build-dir ${quoted(`${build}/ir`)} --check src/Grizzle/Check/Access.idr
export IDRIS2_PATH=${quoted(`${build}/core/ttc`)}:${quoted(`${build}/ir/ttc`)}
cd ${quoted(`${candidate.checkout}/packages/oracle/idris`)} && ${quoted(idris2(home))} --build-dir ${quoted(`${build}/audit`)} --output-dir ${quoted(`${build}/audit/exec`)} Audit.idr -o oracle-audit`,
		{ cwd: candidate.checkout, env: {} }
	)
	return driver
})

/** One configuration imported and audited: what the import left out and carried weaker, and what the engine refused. */
interface ConfigAudit {
	readonly label: string
	readonly imported: Imported
	/** The driver's lines: `decoded` (or why not), each checker's verdict, then each refusal. */
	readonly audit: ReadonlyArray<string>
}

/** A configuration's label as one path segment. */
const slugOf = (label: string): string => Str.replaceAll("/", "_")(label)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/**
 * One reference configuration imported: v1's description dumped by its own engine, carried into a v2 compile input
 * (written `<run>/<label>.desc`, its gaps and approximations beside it), and run through the audit driver.
 */
export const importConfig = Effect.fn("importConfig")(function* (
	runDir: string,
	config: PreparedConfig,
	driver: string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** One root's import of a reference configuration: what the importer made of it, its compile input's canonical text, and where both are written. */
export interface ImportedConfig {
	readonly imported: Imported
	readonly text: string
	readonly base: string
}

/**
 * One reference configuration imported: v1's description dumped by its own engine and carried into a v2 compile input
 * per root (importRoots), each written `<run>/<label>.<root>.desc`, its gaps and approximations beside it.
 */
export const importedConfig = Effect.fn("importedConfig")(function* (
	runDir: string,
	config: PreparedConfig
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
) {
	const fs = yield* FileSystem.FileSystem
	const dumper = `${config.dir}/oracle-dump.ts`
	yield* fs.writeFileString(dumper, dumperText)
	const dumped = yield* checked(
		`dump ${config.label}'s v1 description`,
		"node",
		[...hardened, dumper, config.file, `${config.grizzle}/packages/engine/src`],
		{ cwd: config.dir, env: {} }
	)
	const dump = parseJson(dumped.stdout)
	if (Option.isNone(dump)) {
		return yield* new OracleError({
			reason: new RunBroken({ detail: `${config.label}'s dump is no JSON` })
		})
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const imported = importDesc(dump.value)
	const written = encodeInput(imported.input)
	if (written.kind === "refused") {
		return yield* new OracleError({
			reason: new RunBroken({
				detail: `${config.label}'s import is no compile input: ${written.refusal.code} ${written.refusal.path} ${written.refusal.message}`
			})
		})
	}
	const base = `${runDir}/${slugOf(config.label)}`
	yield* fs.writeFileString(`${base}.desc`, written.text)
	yield* fs.writeFileString(`${base}.gaps.txt`, gapLines(imported.gaps))
	yield* fs.writeFileString(`${base}.approximations.txt`, gapLines(imported.approximations))
	const audited = yield* run(driver, [`${base}.desc`], { cwd: runDir, env: {} })
	yield* fs.writeFileString(`${base}.audit`, audited.stdout)
	const result: ConfigAudit = {
		label: config.label,
		imported,
		audit: Arr.filter(Str.split(audited.stdout, "\n"), Str.isNonEmpty)
	}
	return result
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return yield* Effect.forEach(importRoots(dump.value), (imported) =>
		Effect.gen(function* () {
			const root = imported.input.description.root
			const written = encodeInput(imported.input)
			if (written.kind === "refused") {
				return yield* new OracleError({
					reason: new RunBroken({
						detail: `${config.label}'s import of ${root} is no compile input: ${written.refusal.code} ${written.refusal.path} ${written.refusal.message}`
					})
				})
			}
			const base = `${runDir}/${slugOf(config.label)}.${root}`
			yield* fs.writeFileString(`${base}.desc`, written.text)
			yield* fs.writeFileString(`${base}.gaps.txt`, gapLines(imported.gaps))
			yield* fs.writeFileString(`${base}.approximations.txt`, gapLines(imported.approximations))
			const done: ImportedConfig = { imported, text: written.text, base }
			return done
		})
	)
})

/** One reference configuration imported (importedConfig) and each root's import run through the audit driver. */
export const importConfig = Effect.fn("importConfig")(function* (
	runDir: string,
	config: PreparedConfig,
	driver: string
) {
	const fs = yield* FileSystem.FileSystem
	const roots = yield* importedConfig(runDir, config)
	return yield* Effect.forEach(roots, ({ imported, base }) =>
		Effect.gen(function* () {
			const audited = yield* run(driver, [`${base}.desc`], { cwd: runDir, env: {} })
			yield* fs.writeFileString(`${base}.audit`, audited.stdout)
			const result: ConfigAudit = {
				label: `${config.label} ${imported.input.description.root}`,
				imported,
				audit: Arr.filter(Str.split(audited.stdout, "\n"), Str.isNonEmpty)
			}
			return result
		})
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

const gapLines = (gaps: ReadonlyArray<Gap>): string =>
	Arr.join(
		Arr.map(gaps, (g) => `${g.declaration}: ${g.construct}\n`),
		""
	)

/** How many of each text a list holds, the most first (then by text). */
const tally = (texts: ReadonlyArray<string>): ReadonlyArray<string> => {
	const counts = new Map<string, number>()
	for (const text of texts) {
		counts.set(text, (counts.get(text) ?? 0) + 1)
	}
	const rows = Arr.sort(
		Arr.fromIterable(counts),
		Order.combine(
			Order.mapInput(Order.flip(Order.Number), ([, n]: readonly [string, number]) => n),
			Order.mapInput(Order.String, ([t]: readonly [string, number]) => t)
		)
	)
	return Arr.map(rows, ([text, n]) => `${Str.padStart(6)(String(n))} ${text}`)
}

/**
 * A refusal line's kind for the tally: its code and its detail with each quoted name left out, so a construct's
 * refusals count as one row (`GZ0090 a derived relation`, `GZ0401 … in …`).
 */
const refusalKind = (line: string): string => {
	const [code, , detail] = splitThree(line)
	return `${code} ${Arr.join(
		Arr.map(Str.split(detail, "`"), (part, i) => (i % 2 === 1 ? "…" : part)),
		""
	)}`
}

const splitThree = (line: string): readonly [string, string, string] => {
	const first = Str.indexOf(" ")(line)
	if (Option.isNone(first)) {
		return [line, "", ""]
	}
	const rest = Str.slice(first.value + 1)(line)
	const second = Str.indexOf(" ")(rest)
	return Option.isNone(second)
		? [Str.slice(0, first.value)(line), rest, ""]
		: [
				Str.slice(0, first.value)(line),
				Str.slice(0, second.value)(rest),
				Str.slice(second.value + 1)(rest)
			]
}

/** A configuration's section of the import report: the driver's verdicts, then each tally. */
export const auditSection = (audit: ConfigAudit): ReadonlyArray<string> => {
	const refusals = Arr.filter(audit.audit, Str.startsWith("GZ"))
	const verdicts = Arr.filter(audit.audit, (line) => !Str.startsWith("GZ")(line))
	return [
		`== ${audit.label}`,
		...Arr.map(verdicts, (line) => `engine: ${line}`),
		"refusals by kind:",
		...tally(Arr.map(refusals, refusalKind)),
		`import gaps (${String(audit.imported.gaps.length)} declarations left out or cascaded):`,
		...tally(Arr.map(audit.imported.gaps, (g) => g.construct)),
		`approximations (${String(audit.imported.approximations.length)}):`,
		...tally(Arr.map(audit.imported.approximations, (g) => g.construct))
	]
}
