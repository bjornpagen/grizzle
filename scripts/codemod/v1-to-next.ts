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
 * deleted. `--login-snippets <dir>` writes each kept login module's principals and policies (loginSnippet) there, never an
 * empty one: a module whose principals it cannot write is listed in its UNWRITTEN.txt, for its owner, and a module after
 * `--hand-principals` is one whose owner writes them by hand. A module after `--keep`, and every module a substitute names, is one its owner ported by hand: read, never rewritten
 * or split over, kept; `--v1-originals <root>
 * <dir>` holds each kept module's v1 text at its path from <root>, which the project index and the login snippets read. `--freshness <file>` names, per line `<read>\t<millis>\t<evidence>`, the freshness a consumer states for a watched
 * read (v1 states none), each such read a `g.watch` at it. `--root <history>` names the history the split installation is (layers.ts ROOTS): its root module
 * `src/<history>.schema.ts` beside the configuration. `--grants <file>` writes the grant report (grants-report.ts) of the modules as the rewrite reads them.
 * `--out <dir>...` names the trees the run may write (outputs.ts): every file it writes, creates or deletes lands in one
 * of them, under no node_modules, or the run fails.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import { regex } from "arkregex"
import { grantsReport } from "#scripts/codemod/grants-report.ts"
import { LAYER_NAMES, ROOTS, type Root } from "#scripts/codemod/layers.ts"
import { tsString } from "#scripts/codemod/literal.ts"
import { type Outputs, outputsUnder } from "#scripts/codemod/outputs.ts"
import { noProject, projectOf } from "#scripts/codemod/project.ts"
import {
	type AddedExports,
	pruneImports,
	redirectImports,
	writeAddedExports
} from "#scripts/codemod/redirect.ts"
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
			/** The history the installation is (`--root`): its root module and its one root schema. */
			readonly root: Root
	  }

/**
 * One run of the codemod. The run holds its own AddedExports: every specifier its rewrites, specializations and
 * redirects add an `exports` entry for lands there, and the run writes them through `outputs` after the rewrites,
 * before the split reads the manifests, and again at its end.
 */
const run = (
	paths: ReadonlyArray<string>,
	readOnly: ReadonlyArray<string>,
	drop: ReadonlyArray<string>,
	keep: ReadonlyArray<string>,
	schema: SchemaSplit,
	report: ReadonlyArray<string>,
	snippets: ReadonlyArray<string>,
	originals: ReadonlyArray<string>,
	handWritten: ReadonlyArray<string>,
	freshnessTables: ReadonlyArray<string>,
	outputs: Outputs
): void => {
	const addedExports: AddedExports = new Map()
	const handPrincipals = new Set(handWritten.map((h) => resolve(h)))
	const dropped = new Set(drop.map((d) => resolve(d)))
	const keptAsIs = new Set([
		...keep.map((k) => resolve(k)),
		...(schema.kind === "split" ? [...schema.substitutes.values()].map((sub) => sub.file) : [])
	])
	const files = paths
		.flatMap((p) => modulesUnder(resolve(p)))
		.filter((f) => !dropped.has(f) && !keptAsIs.has(f))
	/** A write of the run: never over a module its owner ported by hand (one owner per file). */
	const write = (file: string, text: string): void => {
		if (!keptAsIs.has(file)) {
			outputs.write(file, text)
		}
	}
	const ported = new Set(files)
	const read = readOnly.flatMap((p) => modulesUnder(resolve(p))).filter((f) => !ported.has(f))
	const inlined = inlineQueryStarts(
		treesOf(files.map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of inlined) {
		write(file, text)
	}
	const relationImports = importRelationsByName(
		addedExports,
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of relationImports) {
		write(file, text)
	}
	const specialized = specializeLevels(
		addedExports,
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported,
		isLedger
	)
	for (const [file, text] of specialized.texts) {
		write(file, text)
	}
	const inModule = specializeInModule(
		addedExports,
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported,
		isLedger
	)
	for (const [file, text] of inModule) {
		write(file, text)
	}
	const inlinedAgain = inlineQueryStarts(
		treesOf(files.map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of inlinedAgain) {
		write(file, text)
	}
	const levelRelations = importRelationsByName(
		addedExports,
		treesOf([...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))),
		ported
	)
	for (const [file, text] of levelRelations) {
		write(file, text)
	}
	const rewritten = new Set([...files, ...specialized.texts.keys()])
	const [originalsRoot, originalsDir] = originals
	const originalOf = (file: string): string => {
		const at =
			originalsRoot === undefined || originalsDir === undefined || !keptAsIs.has(file)
				? undefined
				: join(originalsDir, relative(resolve(originalsRoot), file))
		return readFileSync(at !== undefined && existsSync(at) ? at : file, "utf8")
	}
	const trees = treesOf([...rewritten, ...read].map((file) => ({ file, text: originalOf(file) })))
	const freshness = new Map(
		freshnessTables.flatMap((t) =>
			readFileSync(t, "utf8")
				.split("\n")
				.flatMap((line) => {
					const [entry, millis] = line.split("\t")
					const n = Number(millis)
					return entry === undefined || entry === "" || !Number.isSafeInteger(n) || n < 1
						? []
						: [[entry, n] as const]
				})
		)
	)
	const project = { ...projectOf(trees), freshnessOf: (entry: string) => freshness.get(entry) }
	for (const out of report) {
		outputs.write(out, grantsReport(trees, project))
	}
	/** The law names the run gives, across its modules: an installation holds each name once (law-names.ts). */
	const lawNamesUsed = new Map<string, number>()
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
<<<<<<< 3c833d2785247e2b3fe37ca4f56f7909e06afdae
			const out = rewrite(
				file,
				text,
				tree,
				nextSurface,
				project,
				LAYER_NAMES,
				lawNamesUsed,
				addedExports
			)
=======
			const out = rewrite(file, text, tree, nextSurface, project, LAYER_NAMES, lawNamesUsed)
>>>>>>> 6a1872c439db40d4d69d49819ff2bd9f8956e998
			if (out.changed) {
				write(file, out.code)
			}
			return [
				{ kind: "rewritten", changed: out.changed, gaps: out.gaps.map((g) => ({ ...g, file })) }
			]
		} catch (cause) {
			return [{ kind: "failed", file, cause: String(cause).split("\n")[0] ?? "" }]
		}
	})
	const unwritten: Array<string> = []
	for (const out of snippets) {
		outputs.makeDirectory(out)
		for (const { file, text, tree } of trees) {
			if (
				!keptAsIs.has(file) ||
				tree === undefined ||
				!text.includes(".login(") ||
				!text.includes('"@bjornpagen/grizzle"') ||
				handPrincipals.has(file)
			) {
				continue
			}
<<<<<<< 3c833d2785247e2b3fe37ca4f56f7909e06afdae
			const code = rewrite(
				file,
				text,
				tree,
				nextSurface,
				project,
				LAYER_NAMES,
				new Map(),
				addedExports
			).code
=======
			const code = rewrite(file, text, tree, nextSurface, project, LAYER_NAMES, new Map()).code
>>>>>>> 6a1872c439db40d4d69d49819ff2bd9f8956e998
			const snippet = loginSnippet(code)
			if (!PRINCIPAL_SNIPPET.test(snippet)) {
				unwritten.push(file)
				continue
			}
			outputs.write(join(out, `${basename(dirname(dirname(file)))}-${basename(file)}`), snippet)
		}
	}
	for (const out of snippets) {
		outputs.write(
			join(out, "UNWRITTEN.txt"),
			unwritten
				.map(
					(f) =>
						`${f}\tits login's principals cannot be written (a g.login.principals gap): its owner writes them\n`
				)
				.join("")
		)
	}
	const groupTrees =
		project.groupModules.length === 0
			? []
			: treesOf(project.groupModules.map((g) => ({ file: g.module, text: g.v1 })))
	for (const { file, text, tree } of groupTrees) {
		if (tree !== undefined) {
<<<<<<< 3c833d2785247e2b3fe37ca4f56f7909e06afdae
			outputs.write(
				file,
				rewrite(file, text, tree, nextSurface, noProject, LAYER_NAMES, lawNamesUsed, addedExports)
					.code
			)
=======
			writeFileSync(file, rewrite(file, text, tree, nextSurface, noProject, LAYER_NAMES, lawNamesUsed).code)
>>>>>>> 6a1872c439db40d4d69d49819ff2bd9f8956e998
		}
	}
	writeAddedExports(addedExports, outputs)
	const split =
		schema.kind === "none"
			? undefined
			: splitSchema(
					treesOf(
						[...rewritten, ...read, ...project.groupModules.map((m) => m.module)]
							.filter((file, i, all) => all.indexOf(file) === i)
							.map((file) => ({ file, text: readFileSync(file, "utf8") }))
					),
					schema.entries,
					(file) =>
						!file.includes("/generated/") &&
						!keptAsIs.has(file) &&
						(rewritten.has(file) ||
							project.groupModules.some((m) => m.module === file) ||
							!readFileSync(file, "utf8").includes('"@bjornpagen/grizzle"')),
					schema.configDir,
					schema.substitutes,
					schema.root
				)
	for (const [file, text] of split?.texts ?? []) {
		write(file, text)
	}
	for (const file of rewritten) {
		if (file.endsWith(".schema.ts") || dropped.has(file)) {
			continue
		}
		const text = readFileSync(file, "utf8")
		const digests = runtimeDigests(text, "g")
		if (digests !== text) {
			write(file, digests)
		}
	}
	const config = join(schema.kind === "split" ? schema.configDir : "", "grizzle.config.ts")
	if (schema.kind === "split" && split !== undefined && !keptAsIs.has(config)) {
		outputs.write(
			config,
			`export default {\n\tmodules: [\n${split.modules
				.filter((m) => m.startsWith("@") || existsSync(join(schema.configDir, m)))
				.map((m) => `\t\t${tsString(m)}`)
				.join(
					",\n"
				)}\n\t],\n\tplanAdvice: "off",\n\tinstaller: "bootstrapSuperuser",\n\tretirements: []\n}\n`
		)
	}
	if (schema.kind === "split") {
		const redirected = redirectImports(
			addedExports,
			treesOf(
				[...rewritten, ...(split?.texts.keys() ?? [])]
					.filter(
						(f, i, all) =>
							!dropped.has(f) && !keptAsIs.has(f) && f.endsWith(".ts") && all.indexOf(f) === i
					)
					.map((file) => ({ file, text: readFileSync(file, "utf8") }))
			),
			dropped,
			schema.substitutes,
			project.aliasOf
		)
		for (const [file, text] of redirected) {
			write(file, text)
		}
	}
	const pruned = pruneImports(
		treesOf(
			[...rewritten, ...(split?.texts.keys() ?? [])]
				.filter(
					(f, i, all) =>
						!dropped.has(f) && !keptAsIs.has(f) && f.endsWith(".ts") && all.indexOf(f) === i
				)
				.map((file) => ({ file, text: readFileSync(file, "utf8") }))
		)
	)
	for (const [file, text] of pruned) {
		write(file, text)
	}
	for (const file of dropped) {
		outputs.remove(file)
	}
	writeAddedExports(addedExports, outputs)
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

/**
 * A hand-ported login module's principals and policies as the codemod would write them (`--login-snippets <dir>`): its
 * imports and each `export const <role>Principal`, its policies in its arguments, for the owner to paste, so the
 * grant-to-policy mapping stays the codemod's alone.
 */
const loginSnippet = (code: string): string => {
	const lines = code.split("\n")
	const imports = lines.filter((l) => l.startsWith("import "))
	const blocks: Array<string> = []
	lines.forEach((l) => {
		if (PRINCIPAL_LINE.test(l)) {
			blocks.push(l)
		}
	})
	return `${imports.join("\n")}\n\n${blocks.join("\n\n")}\n`
}
const PRINCIPAL_SNIPPET = regex("^export const [A-Za-z_$][\\w$]*Principal = ", "mu")
const PRINCIPAL_LINE = regex("^export const [A-Za-z_$][\\w$]*Principal = ", "u")

/**
 * The substitutions `--substitute` names, by v1 module: `<v1>[:<name>]=<module>[:<name>]`, merged per module, each
 * followed to its last module where its module is itself substituted (a den flow's level standing for a level a hand port
 * replaces), its names composed.
 */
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
	const settled = new Map<string, Substitute>()
	for (const [v1, first] of out) {
		let at: Substitute = first
		for (let hops = 0; hops < out.size; hops++) {
			const further = out.get(at.file)
			if (further === undefined || further.file === at.file) {
				break
			}
			const names = new Map([...at.names].map(([k, v]) => [k, further.names.get(v) ?? v] as const))
			at = { file: further.file, names: new Map([...further.names, ...names]) }
		}
		settled.set(v1, at)
	}
	return settled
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
/** The history `--root` names, one of ROOTS; the run stops on any other. */
const rootOf = (named: ReadonlyArray<string>): Root => {
	const root = ROOTS.find((r) => named.length === 1 && named[0] === r)
	if (root === undefined) {
		throw new Error(`--root names one history of ${ROOTS.join(", ")}, not ${named.join(" ")}`)
	}
	return root
}
const first = argv.findIndex((a) => a.startsWith("--"))
const [configDir, ...entries] = section("--schema")
run(
	first < 0 ? argv : argv.slice(0, first),
	section("--read"),
	section("--drop"),
	section("--keep"),
	configDir === undefined
		? { kind: "none" }
		: {
				kind: "split",
				configDir: resolve(configDir),
				entries: entries.map((e) => resolve(e)),
				substitutes: substitutesOf(section("--substitute")),
				root: rootOf(section("--root"))
			},
	section("--grants"),
	section("--login-snippets"),
	section("--v1-originals"),
	section("--hand-principals"),
	section("--freshness"),
	outputsUnder(section("--out"))
)
