// The runtime surface the emitters print through (Grizzle.Emit.Runtime's allMembers, golden surface.json), checked on
// the packed packages' loaded JavaScript: every entry a function of its arity. It exists while a generated module
// imports a grizzle runtime; the erasure (CUTOVER-3 T2) deletes it with that import.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as E from "@bjornpagen/grizzle/edge"
import * as R from "@bjornpagen/grizzle/run"

let copyKit
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
R.kit.copy([0], 1, (_row, c) => {
=======
R.kit.copy([0], [], 1, (_row, c) => {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
R.kit.copy([0], [], 1, (_row, c) => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
R.kit.copy([0], [], 1, (_row, c) => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
R.kit.copy([0], [], 1, (_row, c) => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	copyKit = c
	return []
})
const owners = {
	R,
	E,
	Check: R.kit.encode(1, (c) => c).value,
	CopyCheck: copyKit,
	JsonCheck: R.json.decode(1, (c) => c).value
}
const surface = JSON.parse(readFileSync(new URL("./surface.json", import.meta.url), "utf8"))
const missing = []
for (const entry of surface) {
	if (entry.type) continue
	const value = entry.path.reduce(
		(at, key) => (at === undefined ? undefined : at[key]),
		owners[entry.owner]
	)
	if (typeof value !== "function" || value.length !== entry.arity) {
		missing.push(
			`${entry.owner}.${entry.path.join(".")}/${entry.arity}: ${typeof value === "function" ? `arity ${value.length}` : typeof value}`
		)
	}
}
assert.deepEqual(missing, [])
process.stdout.write(`every one of ${surface.length} surface entries is on the loaded runtime\n`)
