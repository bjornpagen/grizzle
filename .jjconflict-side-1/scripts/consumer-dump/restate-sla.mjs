// restate-sla.mjs (grizzle d9f6874d, core/sla.ts): every login states its SLA, g.login(base, name, roles,
// { connections, sla: { millis }, workload }), where qti-pie's checkout writes { connections, workload }. Each g.login
// call in the files named whose options record states no sla gains `sla: { millis: <n> }` right after its connections
// property, both found by parsing the call (TypeScript 5's parser), n the login's own row in SLAS by its declared name,
// the call's second argument, a string literal. A login of no row, a name that is no string literal, a call of other
// than four arguments, options that are no object literal or state no connections, or a login left without sla fail the
// restate; nothing is skipped. A row no file declares is reported, informational ("not declared at <sha>"). Prints each
// file's count. RESTATE_TS names a typescript.js (5.x) to parse with; RESTATE_SHA the qti-pie sha.
const { default: ts } = await import(process.env.RESTATE_TS)
import fs from "node:fs"

/**
 * A stated placeholder, NOT a measurement: it only makes the copy compile, and moves only the two role settings an sla
 * installs, until qti-pie sends the login's measured value (its SLA-MEASURE).
 */
const NOT_A_MEASUREMENT = 600_000

/**
 * Each qti-pie login's sla by declared name, one row each. The timeback rows are qti-pie's provisional values (2026-12-11,
 * via CONN-SERVED 803fea1b): each twice the measured local worst server time, a load login's plus its batch's bytes at a
 * 100 Mbit/s floor. An sla bounds a login's worst single call, never a percentile. Every other row is NOT_A_MEASUREMENT.
 */
const SLAS = new Map([
	["timeback_reader_app", 16_413],
	["timeback_writer_app", 26_894],
	["timeback_metadata_app", 1_617_215],
	["timeback_loader_app", 46_869],
	["result_suite", NOT_A_MEASUREMENT],
	["seated", NOT_A_MEASUREMENT],
	["author_app", NOT_A_MEASUREMENT],
	["uploader_app", NOT_A_MEASUREMENT],
	["publisher_app", NOT_A_MEASUREMENT],
	["check_loader", NOT_A_MEASUREMENT],
	["check_reader", NOT_A_MEASUREMENT],
	["scratch_app", NOT_A_MEASUREMENT],
	["app", NOT_A_MEASUREMENT]
])

const sha = process.env.RESTATE_SHA ?? "?"
const fail = (message) => {
	console.error(`RESTATE-FAILED: ${message}`)
	process.exit(1)
}
/** Whether `callee` is g.login, g a property access receiver named g. */
const loginCallee = (callee) =>
	ts.isPropertyAccessExpression(callee) &&
	ts.isIdentifier(callee.expression) &&
	callee.expression.text === "g" &&
	callee.name.text === "login"
/** The options record's property `name`, or none. */
const member = (options, name) =>
	options.properties.find(
		(p) => p.name !== undefined && ts.isIdentifier(p.name) && p.name.text === name
	)
const declared = new Set()
for (const file of process.argv.slice(2)) {
	const src = fs.readFileSync(file, "utf8")
	const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true)
	const edits = []
	const visit = (n) => {
		if (ts.isCallExpression(n) && loginCallee(n.expression)) {
			if (n.arguments.length !== 4)
				fail(`${file}: a login call of ${n.arguments.length} arguments: ${n.getText(sf)}`)
			const [, name, , options] = n.arguments
			if (!ts.isStringLiteralLike(name))
				fail(`${file}: a login whose name is no string literal: ${n.getText(sf)}`)
			if (!ts.isObjectLiteralExpression(options))
				fail(`${file}: login ${name.text}'s options are no object literal`)
			declared.add(name.text)
			if (member(options, "sla") === undefined) {
				const millis = SLAS.get(name.text)
				if (millis === undefined)
					fail(`${file}: login ${name.text} has no row in restate-sla.mjs's SLAS`)
				const connections = member(options, "connections")
				if (connections === undefined) fail(`${file}: login ${name.text} states no connections`)
				edits.push([connections.end, `, sla: { millis: ${millis} }`])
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
		(ts.isCallExpression(n) &&
			loginCallee(n.expression) &&
			ts.isObjectLiteralExpression(n.arguments[3]) &&
			member(n.arguments[3], "sla") === undefined) ||
		ts.forEachChild(n, left) === true
	if (ts.forEachChild(again, left) === true) fail(`${file} still declares a login without sla`)
	console.log(`${file}: ${edits.length}`)
}
for (const name of SLAS.keys()) {
	if (!declared.has(name)) console.log(`sla: ${name} not declared at ${sha}`)
}
