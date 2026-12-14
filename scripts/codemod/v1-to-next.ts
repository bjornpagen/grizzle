/**
 * `node scripts/codemod/v1-to-next.ts <file or directory>... [--read <file or directory>...] [--schema <config directory>
 * <entry module>...]`: rewrites every TypeScript module under the paths that
 * imports grizzle v1 (`@bjornpagen/grizzle`) into Next's API, in place (rewrite.ts). Every module is read first, by
 * TypeScript's native parser (syntax.ts), with the modules after `--read`, read and never rewritten, so a
 * program takes the name its workload serves it under and a paged read the forms its callers read it in (project.ts). It
 * prints one line per gap left, `file:line construct awaits feature`, then the count of each construct's gaps. A
 * unit whose mutable relations another module declares becomes a lock group module of its own beside it
 * (`<unit>.group.ts`), which the unit's module and the relations' import. A
 * directory is walked whole but for `node_modules` and dot-directories. A module under a `generated` directory is a
 * generator's (den's): it is read, never rewritten; its generator writes it again. Before the rewrite, each module-local query
 * start is written out at its calls, each level's relations a module destructures are imported by name, and each call of
 * qti-pie's ledger on a level is specialized (specialize.ts). After it, `--schema` splits the installation's schema modules
 * out of the entry modules and what they read (schema-split.ts) and writes the configuration's `grizzle.config.ts`.
 * A module after `--drop` is one a port displaces (a v1 den flow's, its generated files): read, never rewritten, then
 * deleted. `--grants <file>` writes the grant report (grants-report.ts) of the modules as the rewrite reads them.
 */

import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { grantsReport } from "#scripts/codemod/grants-report.ts"
import { noProject, projectOf } from "#scripts/codemod/project.ts"
import { type Gap, rewrite, runtimeDigests } from "#scripts/codemod/rewrite.ts"
import { type Substitute, splitSchema } from "#scripts/codemod/schema-split.ts"
import {
	importRelationsByName,
	inlineQueryStarts,
	specializeInModule,
	specializeLevels
} from "#scripts/codemod/specialize.ts"
import { nextSurface } from "#scripts/codemod/surface.ts"
import { treesOf } from "#scripts/codemod/syntax.ts"

const isModule = (path: string): boolean =>
	(path.endsWith(".ts") || path.endsWith(".tsx")) && !path.endsWith(".d.ts")

/** qti-pie's ledger: the level-generic library a consumer's calls on its level specialize (specialize.ts). */
const isLedger = (file: string): boolean => file.includes("/qti-pie/packages/ledger/src/")

const modulesUnder = (path: string): ReadonlyArray<string> =>
	statSync(path).isDirectory()
		? readdirSync(path, { withFileTypes: true }).flatMap((e) =>
				e.name === "node_modules" || e.name.startsWith(".") ? [] : modulesUnder(join(path, e.name))
			)
		: isModule(path)
			? [path]
			: []

/** What one module's rewrite left: its gaps, whether it changed, or the defect that stopped it. */
type Outcome =
	| {
			readonly kind: "rewritten"
			readonly gaps: ReadonlyArray<Gap & { readonly file: string }>
			readonly changed: boolean
	  }
	| { readonly kind: "generated" }
	| { readonly kind: "failed"; readonly file: string; readonly cause: string }

/** Whether the run splits an installation's schema modules out: its configuration's directory and the modules its levels stand in. */
type SchemaSplit =
	| { readonly kind: "none" }
	| {
			readonly kind: "split"
			readonly configDir: string
			readonly entries: ReadonlyArray<string>
			/**
			 * The v1 modules a Next module stands for (`--substitute <v1>[:<name>]=<module>[:<name>]`): a den flow's level,
			 * by its port or by the level it stood over, a name renamed where both are given.
			 */
			readonly substitutes: ReadonlyMap<string, Substitute>
	  }

const run = (
	paths: ReadonlyArray<string>,
	readOnly: ReadonlyArray<string>,
	drop: ReadonlyArray<string>,
	schema: SchemaSplit,
	report: ReadonlyArray<string>
): void => {
	const dropped = new Set(drop.map((d) => resolve(d)))
	const files = paths.flatMap((p) => modulesUnder(resolve(p))).filter((f) => !dropped.has(f))
	const ported = new Set(files)
	const read = readOnly.flatMap((p) => modulesUnder(resolve(p))).filter((f) => !ported.has(f))
	const inlined = inlineQueryStarts(
		treesOf(files.map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of inlined) {
		writeFileSync(file, text)
	}
	const relationImports = importRelationsByName(
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of relationImports) {
		writeFileSync(file, text)
	}
	const specialized = specializeLevels(
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported,
		isLedger
	)
	for (const [file, text] of specialized.texts) {
		writeFileSync(file, text)
	}
	const inModule = specializeInModule(
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported,
		isLedger
	)
	for (const [file, text] of inModule) {
		writeFileSync(file, text)
	}
	const inlinedAgain = inlineQueryStarts(
		treesOf(files.map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of inlinedAgain) {
		writeFileSync(file, text)
	}
	const levelRelations = importRelationsByName(
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of levelRelations) {
		writeFileSync(file, text)
	}
	const rewritten = new Set([...files, ...specialized.texts.keys()])
	const trees = treesOf(
		[...rewritten, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))
	)
	const project = projectOf(trees)
	for (const out of report) {
		writeFileSync(out, grantsReport(trees, project))
	}
	const outcomes = trees.flatMap(({ file, text, tree }): ReadonlyArray<Outcome> => {
		if (!rewritten.has(file)) {
			return []
		}
		if (file.includes("/generated/")) {
			return [{ kind: "generated" }]
		}
		if (!text.includes('@bjornpagen/grizzle"') || tree === undefined) {
			return []
		}
		try {
			const out = rewrite(file, text, tree, nextSurface, project)
			if (out.changed) {
				writeFileSync(file, out.code)
			}
			return [
				{ kind: "rewritten", changed: out.changed, gaps: out.gaps.map((g) => ({ ...g, file })) }
			]
		} catch (cause) {
			return [{ kind: "failed", file, cause: String(cause).split("\n")[0] ?? "" }]
		}
	})
	const groupTrees =
		project.groupModules.length === 0
			? []
			: treesOf(project.groupModules.map((g) => ({ file: g.module, text: g.v1 })))
	for (const { file, text, tree } of groupTrees) {
		if (tree !== undefined) {
			writeFileSync(file, rewrite(file, text, tree, nextSurface, noProject).code)
		}
	}
	const split =
		schema.kind === "none"
			? undefined
			: splitSchema(
					treesOf(
						[...rewritten, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))
					),
					schema.entries,
					(file) =>
						!file.includes("/generated/") &&
						(rewritten.has(file) || !readFileSync(file, "utf8").includes('"@bjornpagen/grizzle"')),
					schema.configDir,
					schema.substitutes
				)
	for (const [file, text] of split?.texts ?? []) {
		writeFileSync(file, text)
	}
	for (const file of rewritten) {
		if (file.endsWith(".schema.ts") || dropped.has(file)) {
			continue
		}
		const text = readFileSync(file, "utf8")
		const digests = runtimeDigests(text, "g")
		if (digests !== text) {
			writeFileSync(file, digests)
		}
	}
	if (schema.kind === "split" && split !== undefined) {
		writeFileSync(
			join(schema.configDir, "grizzle.config.ts"),
			`export default {\n\tmodules: [\n${split.modules.map((m) => `\t\t${JSON.stringify(m)}`).join(",\n")}\n\t],\n\tplanAdvice: "off",\n\tinstaller: "bootstrapSuperuser"\n}\n`
		)
	}
	for (const file of dropped) {
		rmSync(file, { force: true })
	}
	const splitGaps = (split?.gaps ?? []).map((g) => ({
		file: g.file,
		line: g.line,
		construct: "schema.split",
		awaits: `${g.name}: ${g.cause}`
	}))
	const gaps = [...outcomes.flatMap((o) => (o.kind === "rewritten" ? o.gaps : [])), ...splitGaps]
	const lines = [
		...outcomes.flatMap((o) =>
			o.kind === "failed" ? [`${o.file}:1 codemod.failure ${o.cause}`] : []
		),
		...gaps.map((g) => `${g.file}:${String(g.line)} ${g.construct} awaits ${g.awaits}`)
	]
	const counts = Map.groupBy(gaps, (g) => g.construct)
	const changed = outcomes.filter((o) => o.kind === "rewritten" && o.changed).length
	const generated = outcomes.filter((o) => o.kind === "generated").length
	process.stdout.write(
		[
			...lines,
			"",
			`${String(changed)} modules rewritten, ${String(groupTrees.length)} lock group modules written, ${String(gaps.length)} gaps; ${String(generated)} generated modules left for their generator`,
			...[...counts]
				.toSorted((a, b) => b[1].length - a[1].length)
				.map(([construct, list]) => `${String(list.length)}\t${construct}`),
			""
		].join("\n")
	)
}

/** The substitutions `--substitute` names, by v1 module: `<v1>[:<name>]=<module>[:<name>]`, merged per module. */
const substitutesOf = (pairs: ReadonlyArray<string>): ReadonlyMap<string, Substitute> => {
	const out = new Map<string, { file: string; names: Map<string, string> }>()
	for (const pair of pairs) {
		const [from = "", to = ""] = pair.split("=")
		const [v1 = "", oldName] = from.split(":")
		const [next = "", newName] = to.split(":")
		const entry = out.get(resolve(v1)) ?? { file: resolve(next), names: new Map<string, string>() }
		if (oldName !== undefined && newName !== undefined) {
			entry.names.set(oldName, newName)
		}
		out.set(resolve(v1), entry)
	}
	return out
}

/** The arguments of each section: the paths to rewrite, then `--read`'s, then `--schema`'s. */
const argv = process.argv.slice(2)
const section = (flag: string): ReadonlyArray<string> => {
	const at = argv.indexOf(flag)
	if (at < 0) {
		return []
	}
	const next = argv.findIndex((a, i) => i > at && a.startsWith("--"))
	return argv.slice(at + 1, next < 0 ? argv.length : next)
}
const first = argv.findIndex((a) => a.startsWith("--"))
const [configDir, ...entries] = section("--schema")
run(
	first < 0 ? argv : argv.slice(0, first),
	section("--read"),
	section("--drop"),
	configDir === undefined
		? { kind: "none" }
		: {
				kind: "split",
				configDir: resolve(configDir),
				entries: entries.map((e) => resolve(e)),
				substitutes: substitutesOf(section("--substitute"))
			},
	section("--grants")
)
