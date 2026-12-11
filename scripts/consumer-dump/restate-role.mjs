// restate-role.mjs <file>...: consumer-dump.sh's rewrite of g.role(...) calls; its call scanner (findCalls, parseArgs) comes
// first, the rewrite after it.
// find calls `<callee>(` in a source text; returns [{start, open, close, args:[{s,e}]}]
// Handles strings, template literals with ${} nesting, line/block comments. Inside template literal text,
// calls are also found (code in generated source), scanning the template text as code.
export function findCalls(src, nameRe) {
	const out = []
	const re = new RegExp(`(?<![A-Za-z0-9_$])(?:${nameRe})\\(`, "g")
	let m
	while ((m = re.exec(src))) {
		const open = m.index + m[0].length - 1
		const r = parseArgs(src, open)
		if (r) out.push({ start: m.index, open, close: r.close, args: r.args })
	}
	return out
}
// parse from '(' at i; returns close index and top-level arg spans; treats text as code even inside templates
export function parseArgs(src, i) {
	let depth = 0,
		args = [],
		argStart = i + 1
	const stack = []
	for (let k = i; k < src.length; k++) {
		const c = src[k]
		if (c === "/" && src[k + 1] === "/") {
			const e = src.indexOf("\n", k)
			if (e < 0) return null
			k = e
			continue
		}
		if (c === "/" && src[k + 1] === "*") {
			const e = src.indexOf("*/", k + 2)
			if (e < 0) return null
			k = e + 1
			continue
		}
		if (c === '"' || c === "'") {
			let j = k + 1
			while (j < src.length && src[j] !== c) {
				if (src[j] === "\\") j++
				if (src[j] === "\n") return null
				j++
			}
			k = j
			continue
		}
		if (c === "`") {
			// template: skip text, recurse on ${...}
			let j = k + 1
			while (j < src.length && src[j] !== "`") {
				if (src[j] === "\\") {
					j += 2
					continue
				}
				if (src[j] === "$" && src[j + 1] === "{") {
					const r = skipBraces(src, j + 1)
					if (r < 0) return null
					j = r + 1
					continue
				}
				j++
			}
			k = j
			continue
		}
		if (c === "(" || c === "[" || c === "{") {
			depth++
			continue
		}
		if (c === ")" || c === "]" || c === "}") {
			depth--
			if (depth === 0) {
				if (src.slice(argStart, k).trim() !== "") args.push({ s: argStart, e: k })
				return { close: k, args }
			}
			continue
		}
		if (c === "," && depth === 1) {
			args.push({ s: argStart, e: k })
			argStart = k + 1
		}
	}
	return null
}
function skipBraces(src, i) {
	// i at '{'; returns index of matching '}'
	let d = 0
	for (let k = i; k < src.length; k++) {
		const c = src[k]
		if (c === '"' || c === "'") {
			let j = k + 1
			while (j < src.length && src[j] !== c) {
				if (src[j] === "\\") j++
				j++
			}
			k = j
			continue
		}
		if (c === "`") {
			let j = k + 1
			while (j < src.length && src[j] !== "`") {
				if (src[j] === "\\") {
					j += 2
					continue
				}
				if (src[j] === "$" && src[j + 1] === "{") {
					j = skipBraces(src, j + 1) + 1
					continue
				}
				j++
			}
			k = j
			continue
		}
		if (c === "{") d++
		if (c === "}") {
			d--
			if (d === 0) return k
		}
	}
	return -1
}

// restate-role.mjs <file>...: a consumer copy's g.role(...) calls in the spelling of grizzle's RoleDefinition
// (role(base, name, relations, { writes, contexts, scope })): a call of three arguments gains the definition of none,
// one of four whose definition is wholeWritesOf(base) takes it as its writes, and one whose definition is the old options record is read through restatedRoleOptions, a helper the file
// gains, which takes each insert and write list's names to their mode in order. Rewrites the copy only.
import { readFileSync as readCopy, writeFileSync as writeCopy } from "node:fs"
const helper = `const restatedRoleOptions = (o) => ({ writes: Object.fromEntries([...(o.insert ?? []).map((n) => [n, "insert"]), ...(o.write ?? []).map((n) => [n, "write"])]), contexts: o.contexts ?? [], scope: o.scope ?? {} });\n`
for (const f of process.argv.slice(2)) {
	let src = readCopy(f, "utf8")
	const calls = findCalls(src, "g\\.role").filter((c) => c.args.length === 3 || c.args.length === 4)
	const edits = []
	for (const c of calls) {
		if (c.args.length === 3) {
			edits.push({ s: c.args[2].e, e: c.args[2].e, t: ", { writes: {}, contexts: [], scope: {} }" })
			continue
		}
		const a = c.args[3]
		const t = src.slice(a.s, a.e)
		if (/^\s*\{\s*writes\b/.test(t)) continue
		if (/^\s*(?:g\.)?wholeWritesOf\([^()]*\)\s*$/.test(t)) {
			edits.push({ s: a.s, e: a.e, t: ` { writes: ${t.trim()}, contexts: [], scope: {} }` })
			continue
		}
		edits.push({ s: a.s, e: a.e, t: ` restatedRoleOptions(${t.trim()})` })
	}
	if (edits.length === 0) continue
	edits.sort((x, y) => y.s - x.s)
	for (const ed of edits) src = src.slice(0, ed.s) + ed.t + src.slice(ed.e)
	if (src.includes("restatedRoleOptions(")) {
		const lines = src.split("\n")
		let last = -1
		for (let i = 0; i < lines.length; i++) if (/^(import |\} from )/.test(lines[i])) last = i
		lines.splice(last + 1, 0, helper)
		src = lines.join("\n")
	}
	writeCopy(f, src)
	console.log(`restated ${f}: g.role(base, name, relations, { writes, contexts, scope })`)
}
