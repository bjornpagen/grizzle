// restate-logic.mjs (lane R3-RULES, neon-r3 pub-laws#1 + pub-laws#6, via MERGE-SWEEP): restates a rule's and a row's
// comparisons and connectives as Logic's and a rule's param as the free one, in the files named, where qti-pie's
// checkout writes them on a callback's parameter: p.eq(..) .. p.or(..) as g.Logic.eq(..) .. g.Logic.or(..), p.not(x)
// of one argument as g.Logic.not(x) (a rule's relational p.not(source, bindings) stays), p.param(..) as g.param(..), and
// p.charLength(..), p.octetLength(..), p.utf16Length(..) as g.Text's. p is a parameter of an enclosing function, the
// row or the rule its builder passes. Prints the count per file. RESTATE_TS names a typescript.js (5.x) to parse with.
const { default: ts } = await import(process.env.RESTATE_TS)
import fs from "node:fs"
const logic = new Set(["eq", "ne", "lt", "le", "gt", "ge", "between", "in", "and", "or"])
const text = new Set(["charLength", "octetLength", "utf16Length"])
const isParam = (id) => {
	for (let p = id.parent; p; p = p.parent) {
		if (
			ts.isFunctionLike(p) &&
			p.parameters?.some((q) => ts.isIdentifier(q.name) && q.name.text === id.text)
		)
			return true
	}
	return false
}
for (const file of process.argv.slice(2)) {
	const src = fs.readFileSync(file, "utf8")
	const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true)
	const edits = []
	const visit = (n) => {
		if (
			ts.isCallExpression(n) &&
			ts.isPropertyAccessExpression(n.expression) &&
			ts.isIdentifier(n.expression.expression)
		) {
			const recv = n.expression.expression
			const m = n.expression.name.text
			if (recv.text !== "g" && isParam(recv)) {
				const to = logic.has(m)
					? `g.Logic.${m}`
					: m === "not" && n.arguments.length === 1
						? "g.Logic.not"
						: m === "param"
							? "g.param"
							: text.has(m)
								? `g.Text.${m}`
								: undefined
				if (to !== undefined) edits.push([n.expression.getStart(sf), n.expression.end, to])
			}
		}
		ts.forEachChild(n, visit)
	}
	visit(sf)
	let out = src
	for (const [a, b, t] of edits.sort((x, y) => y[0] - x[0]))
		out = out.slice(0, a) + t + out.slice(b)
	fs.writeFileSync(file, out)
	console.log(`${file}: ${edits.length}`)
}
