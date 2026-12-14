/**
 * `node scripts/codemod/v1-to-next.ts <file or directory>...`: rewrites every TypeScript module under the paths that
 * imports grizzle v1 (`@bjornpagen/grizzle`) into Next's API, in place (rewrite.ts), and prints one line per gap
 * left, `file:line construct awaits feature`, then the count of each construct's gaps. A directory is walked whole
 * but for `node_modules` and dot-directories. The rewrite is deterministic: run twice, the second run changes nothing.
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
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
for (const file of process.argv.slice(2).flatMap(modulesUnder)) {
	const source = readFileSync(file, "utf8")
	if (!source.includes('@bjornpagen/grizzle"')) {
		continue
	}
	const out = rewrite(file, source, nextSurface)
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
process.stdout.write(`\n${String(changed)} modules rewritten, ${String(all.length)} gaps\n`)
for (const [construct, n] of [...counts].toSorted((a, b) => b[1] - a[1])) {
	process.stdout.write(`${String(n)}\t${construct}\n`)
}
