import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { OracleError, RunBroken } from "#oracle/errors.ts"
import type { Home } from "#oracle/home.ts"
import { type Imported, importRoots } from "#oracle/import/desc.ts"
import { dumperText } from "#oracle/import/dump.ts"
import type { Gap } from "#oracle/import/read.ts"
import { parseJson } from "#oracle/json.ts"
import type { PreparedConfig, Side } from "#oracle/prepare.ts"
import { checked, hardened, quoted, run, shell } from "#oracle/process.ts"

/**
 * The candidate's audit driver, built once per commit against its own grizzle package with its pinned Idris.
 * The oracle keeps the package interfaces and driver together so its checkout stays clean.
 */
export const auditDriver = Effect.fn("auditDriver")(function* (home: Home, candidate: Side) {
	const fs = yield* FileSystem.FileSystem
	const build = `${home.root}/idris/${candidate.commit}`
	const driver = `${build}/audit/exec/grizzle-oracle-audit`
	if (yield* fs.exists(driver)) {
		return driver
	}
	yield* shell(
		`build the audit driver at ${candidate.commit}`,
		`rm -rf ${quoted(build)} && mkdir -p ${quoted(build)}
test/idris2.sh --build-dir ${quoted(build)} --typecheck grizzle.ipkg
export IDRIS2_PATH=${quoted(`${build}/ttc`)}
test/idris2.sh --total --source-dir test/oracle/src --build-dir ${quoted(`${build}/audit`)} -o grizzle-oracle-audit test/oracle/src/Audit.idr`,
		{ cwd: `${candidate.checkout}/compiler`, env: {} }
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
