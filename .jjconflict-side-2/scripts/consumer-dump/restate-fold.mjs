// restate-fold.mjs (lane FOLD-REDESIGN, neon-r3 pub-schema-api#8): restates every
// fold(family, Monoid.m, on(member, ...group, value?, ...pairs), on(owner, ...key, ...ends)) as
// fold(family, Monoid.m, members, { value?, running?, ends }) in the files named. The group is as long as the owner
// key, the end side's terms less one per plane; the family's kind (counted: no running) is read off its declaration,
// the nearest one above the call; members are "every", or the predicate of a select(...) the step reads, inline or by
// a declaration. Prints REWROTE/SKIP lines; exits 1 on any SKIP. RESTATE_TS names a typescript.js (5.x) to parse with.
const { default: ts } = await import(process.env.RESTATE_TS)
import fs from "node:fs"
const calleeName = (sf, e) =>
	ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : ""
const isCallTo = (sf, n, name) =>
	n && ts.isCallExpression(n) && calleeName(sf, n.expression) === name
let failed = 0
for (const file of process.argv.slice(2)) {
	const text = fs.readFileSync(file, "utf8")
	const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
	const decls = new Map()
	const collect = (n) => {
		if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer)
			decls.set(n.name.text, n.initializer)
		ts.forEachChild(n, collect)
	}
	collect(sf)
	const edits = []
	// The initializer of the declaration of `name` nearest above `at`: the innermost block holding one.
	const resolve = (name, at) => {
		for (let p = at.parent; p; p = p.parent) {
			const statements = ts.isBlock(p) || ts.isSourceFile(p) ? p.statements : undefined
			if (!statements) continue
			for (const st of statements) {
				if (!ts.isVariableStatement(st)) continue
				for (const d of st.declarationList.declarations) {
					if (ts.isIdentifier(d.name) && d.name.text === name && d.initializer) return d.initializer
				}
			}
		}
		return undefined
	}
	const familyKind = (e) => {
		let n = e
		for (let i = 0; i < 4 && n && ts.isIdentifier(n); i++) n = resolve(n.text, n)
		while (n && (ts.isAsExpression(n) || ts.isParenthesizedExpression(n))) n = n.expression
		if (n && ts.isCallExpression(n)) {
			const name = calleeName(sf, n.expression)
			if (name === "law" && n.arguments[1]) return familyKind(n.arguments[1])
			if (["counted", "countedBuilder"].includes(name)) return "counted"
			if (["ordered", "tree", "orderedBuilder", "treeBuilder"].includes(name)) return "sequence"
		}
		return undefined
	}
	const membersOf = (src) => {
		let n = src
		if (isCallTo(sf, n, "select") || isCallTo(sf, n, "selectBuilder"))
			return n.arguments[1].getText(sf)
		if (ts.isIdentifier(n)) {
			const d = resolve(n.text, n)
			if (d && (isCallTo(sf, d, "select") || isCallTo(sf, d, "selectBuilder")))
				return d.arguments[1].getText(sf)
			return '"every"'
		}
		return undefined
	}
	const visit = (n) => {
		if (
			ts.isCallExpression(n) &&
			calleeName(sf, n.expression) === "fold" &&
			n.arguments.length === 4
		) {
			const [fa, mo, st, en] = n.arguments
			const where = `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`
			if (!isCallTo(sf, st, "on") || !isCallTo(sf, en, "on")) {
				ts.forEachChild(n, visit)
				return
			}
			if (st.arguments.length === 2 && ts.isArrayLiteralExpression(st.arguments[1])) {
				ts.forEachChild(n, visit)
				return
			}
			const m = /Monoid\.(\w+)$/.exec(mo.getText(sf))
			const kind = familyKind(fa)
			const members = membersOf(st.arguments[0])
			if (!m || !kind || !members) {
				console.log(`SKIP ${where} monoid=${m?.[1]} kind=${kind} members=${members}`)
				failed++
				return
			}
			const monoid = m[1]
			const planes = monoid === "twos" ? 2 : 1
			const stT = st.arguments.slice(1).map((a) => a.getText(sf))
			const enT = en.arguments.slice(1).map((a) => a.getText(sf))
			const keyLen = enT.length - planes
			const rest = stT.slice(keyLen)
			const value = monoid === "count" ? [] : [rest[0]]
			const pairs = monoid === "count" ? rest : rest.slice(1)
			if (
				keyLen < 1 ||
				pairs.length % 2 !== 0 ||
				(pairs.length !== 0 && pairs.length !== 2 * planes) ||
				(kind === "counted" && pairs.length > 0)
			) {
				console.log(`SKIP ${where} shape keyLen=${keyLen} pairs=${pairs.length}`)
				failed++
				return
			}
			const parts = []
			if (value.length) parts.push(`value: ${value[0]}`)
			if (kind === "sequence") {
				const running = []
				for (let i = 0; i < pairs.length; i += 2)
					running.push(`{ before: ${pairs[i]}, after: ${pairs[i + 1]} }`)
				parts.push(`running: ${running.length ? `[${running.join(", ")}]` : '"hidden"'}`)
			}
			parts.push(`ends: [${enT.slice(keyLen).join(", ")}]`)
			const out = `${n.expression.getText(sf)}(${fa.getText(sf)}, ${mo.getText(sf)}, ${members}, { ${parts.join(", ")} })`
			edits.push([n.getStart(sf), n.getEnd(), out])
			console.log(`REWROTE ${where}`)
			return
		}
		ts.forEachChild(n, visit)
	}
	visit(sf)
	if (edits.length) {
		let s = text
		for (const [a, b, r] of edits.sort((x, y) => y[0] - x[0])) s = s.slice(0, a) + r + s.slice(b)
		fs.writeFileSync(file, s)
	}
}
process.exitCode = failed ? 1 : 0
