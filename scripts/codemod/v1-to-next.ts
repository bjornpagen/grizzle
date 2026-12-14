/**
 * `node scripts/codemod/v1-to-next.ts <file or directory>... [--read <file or directory>...]`: rewrites every TypeScript module under the paths that
 * imports grizzle v1 (`@bjornpagen/grizzle`) into Next's API, in place (rewrite.ts). Every module is read first, by
 * TypeScript's native parser (syntax.ts), with the modules after `--read`, read and never rewritten, so a
 * program takes the name its workload serves it under and a paged read the forms its callers read it in (project.ts). It
 * prints one line per gap left, `file:line construct awaits feature`, then the count of each construct's gaps. A
 * unit whose mutable relations another module declares becomes a lock group module of its own beside it
 * (`<unit>.group.ts`), which the unit's module and the relations' import. A
 * directory is walked whole but for `node_modules` and dot-directories. A module under a `generated` directory is a
 * generator's (den's): it is read, never rewritten; its generator writes it again. The rewrite is deterministic: run
 * twice, the second run changes nothing.
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { noProject, projectOf } from "#scripts/codemod/project.ts"
import { type Gap, rewrite } from "#scripts/codemod/rewrite.ts"
import { nextSurface } from "#scripts/codemod/surface.ts"
import { treesOf } from "#scripts/codemod/syntax.ts"

const isModule = (path: string): boolean =>
	(path.endsWith(".ts") || path.endsWith(".tsx")) && !path.endsWith(".d.ts")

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

const run = (paths: ReadonlyArray<string>, readOnly: ReadonlyArray<string>): void => {
	const files = paths.flatMap((p) => modulesUnder(resolve(p)))
	const rewritten = new Set(files)
	const read = readOnly.flatMap((p) => modulesUnder(resolve(p))).filter((f) => !rewritten.has(f))
	const trees = treesOf(
		[...files, ...read].map((file) => ({ file, text: readFileSync(file, "utf8") }))
	)
	const project = projectOf(trees)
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
	const gaps = outcomes.flatMap((o) => (o.kind === "rewritten" ? o.gaps : []))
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

const argv = process.argv.slice(2)
const split = argv.indexOf("--read")
run(split < 0 ? argv : argv.slice(0, split), split < 0 ? [] : argv.slice(split + 1))
