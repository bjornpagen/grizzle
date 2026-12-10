// restate-unit.mjs (lane PHYS-NAMES, grizzle 2d5190d6): every unit states how its calls borrow it, g.unit(name,
// heading, "keyed" | "bulk") and g.unit.sealed(name, heading, "keyed" | "bulk"), where qti-pie's checkout writes
// g.unit(name, heading) and g.unit.sealed(name, heading), which borrowed by key. Each such call of two arguments in the
// files named gains a third: "bulk" for a unit the list BULK names by its declared name, the call's first argument, a
// string literal, and "keyed", today's per-key borrow, for every other, so a dump stays comparable. Every name in BULK
// a file declares is reported; a name of REQUIRED no file declares fails the restate, and any other name of BULK no file
// declares is reported "not declared at <sha>". A call whose name is no string literal, of other than two or three
// arguments, or a g.unit call left of two arguments fails it. Prints each file's count. RESTATE_TS names a typescript.js
// (5.x) to parse with; RESTATE_BULK and RESTATE_REQUIRED are space-separated names; RESTATE_SHA the qti-pie sha.
const { default: ts } = await import(process.env.RESTATE_TS)
import fs from "node:fs"
const bulk = new Set((process.env.RESTATE_BULK ?? "").split(" ").filter((n) => n !== ""))
const required = (process.env.RESTATE_REQUIRED ?? "").split(" ").filter((n) => n !== "")
const sha = process.env.RESTATE_SHA ?? "?"
const fail = (message) => {
	console.error(`RESTATE-FAILED: ${message}`)
	process.exit(1)
}
for (const name of required) {
	if (!bulk.has(name)) fail(`the required name ${name} is not in the bulk list`)
}
/** Whether `callee` is g.unit or g.unit.sealed, g a property access receiver named g. */
const unitCallee = (callee) =>
	ts.isPropertyAccessExpression(callee) &&
	((ts.isIdentifier(callee.expression) &&
		callee.expression.text === "g" &&
		callee.name.text === "unit") ||
		(ts.isPropertyAccessExpression(callee.expression) &&
			ts.isIdentifier(callee.expression.expression) &&
			callee.expression.expression.text === "g" &&
			callee.expression.name.text === "unit" &&
			callee.name.text === "sealed"))
const declared = new Set()
for (const file of process.argv.slice(2)) {
	const src = fs.readFileSync(file, "utf8")
	const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true)
	const edits = []
	const visit = (n) => {
		if (ts.isCallExpression(n) && unitCallee(n.expression)) {
			const [name] = n.arguments
			if (name === undefined || !ts.isStringLiteralLike(name)) {
				fail(`${file}: a unit call whose name is no string literal: ${n.getText(sf)}`)
			}
			if (n.arguments.length !== 2 && n.arguments.length !== 3) {
				fail(`${file}: a unit call of ${n.arguments.length} arguments: ${n.getText(sf)}`)
			}
			declared.add(name.text)
			if (n.arguments.length === 2) {
				const borrow = bulk.has(name.text) ? "bulk" : "keyed"
				edits.push([n.arguments[1].end, `, "${borrow}"`])
			}
		}
		ts.forEachChild(n, visit)
	}
	visit(sf)
	let out = src
	for (const [at, text] of edits.sort((x, y) => y[0] - x[0]))
		out = out.slice(0, at) + text + out.slice(at)
	fs.writeFileSync(file, out)
	const again = ts.createSourceFile(file, out, ts.ScriptTarget.Latest, true)
	const left = (n) =>
		(ts.isCallExpression(n) && unitCallee(n.expression) && n.arguments.length === 2) ||
		ts.forEachChild(n, left) === true
	if (ts.forEachChild(again, left) === true) fail(`${file} still calls a unit of two arguments`)
	console.log(`${file}: ${edits.length}`)
}
for (const name of bulk) {
	if (declared.has(name)) {
		console.log(`bulk: ${name}`)
	} else if (required.includes(name)) {
		fail(`the bulk unit ${name} is declared by no unit call at qti-pie ${sha}`)
	} else {
		console.log(`bulk: ${name} not declared at ${sha}`)
	}
}
