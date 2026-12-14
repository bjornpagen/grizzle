import { readFileSync } from "node:fs"
import { lex } from "#compiler/sql/lexer.ts"
const files = readFileSync("/tmp/claude-1000/bodyfiles", "utf8").trim().split("\n")
for (const f of files) {
	const src = readFileSync(f, "utf8")
	const re = /fn\.body`((?:[^`\\]|\\.)*)`/g
	for (const m of src.matchAll(re)) {
		const body = m[1].replace(/\$\{[^}]*\}/g, " x ")
		const { tokens } = lex(body)
		for (let i = 0; i + 1 < tokens.length; i++) {
			const t = tokens[i], n = tokens[i + 1], p = tokens[i - 1]
			if ((t.kind === "word" || t.kind === "quotedIdent") && n.kind === "punct" && n.text === "." && !(p?.kind === "punct" && p.text === ".")) {
				console.log(f, t.text)
			}
			if (t.kind === "word" && t.upper === "EXECUTE") console.log(f, "EXECUTE")
		}
	}
}
