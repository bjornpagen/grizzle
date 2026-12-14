/**
 * `node scripts/codemod/v1-to-next.ts <file or directory>...`: rewrites every TypeScript module under the paths that
 * imports grizzle v1 (`@bjornpagen/grizzle`) into Next's API, in place (rewrite.ts), every module read first so a
 * program takes the name its workload serves it under (project.ts), and prints one line per gap
 * left, `file:line construct awaits feature`, then the count of each construct's gaps. A directory is walked whole
 * but for `node_modules` and dot-directories. A module under a `generated` directory is a generator's (den's): it is
 * read, never rewritten; its generator writes it again. The rewrite is deterministic: run twice, the second run changes
 * nothing.
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { projectOf } from "#scripts/codemod/project.ts"
import { type Gap, rewrite } from "#scripts/codemod/rewrite.ts"
import { nextSurface } from "#scripts/codemod/surface.ts"

const modulesUnder = (path: string): ReadonlyArray<string> =>
	statSync(path).isDirectory()
		? readdirSync(path, { withFileTypes: true }).flatMap((e) =>
				e.name === "node_modules" || e.name.startsWith(".") ? [] : modulesUnder(join(path, e.name))
			)
		: /\.tsx?$/u.test(path) && !path.endsWith(".d.ts")
			? [path]
			: []

const all: Array<Gap & { readonly file: string }> = []
let changed = 0
const files = process.argv.slice(2).flatMap((p) => modulesUnder(resolve(p)))
const project = projectOf(files)
let generated = 0
for (const file of files) {
	if (file.includes("/generated/")) {
		generated += 1
		continue
	}
	const source = readFileSync(file, "utf8")
	if (!source.includes('@bjornpagen/grizzle"')) {
		continue
	}
	let out: ReturnType<typeof rewrite>
	try {
		out = rewrite(file, source, nextSurface, project)
	} catch (cause) {
		process.stdout.write(`${file}:1 codemod.failure ${String(cause).split("\n")[0] ?? ""}\n`)
		continue
	}
	if (out.changed) {
		writeFileSync(file, out.code)
		changed += 1
	}
	all.push(...out.gaps.map((g) => ({ ...g, file })))
}
const counts = new Map<string, number>()
for (const g of all) {
	process.stdout.write(`${g.file}:${String(g.line)} ${g.construct} awaits ${g.awaits}\n`)
	counts.set(g.construct, (counts.get(g.construct) ?? 0) + 1)
}
process.stdout.write(
	`\n${String(changed)} modules rewritten, ${String(all.length)} gaps; ${String(generated)} generated modules left for their generator\n`
)
for (const [construct, n] of [...counts].toSorted((a, b) => b[1] - a[1])) {
	process.stdout.write(`${String(n)}\t${construct}\n`)
}
