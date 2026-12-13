/**
 * The two modules a fixture's preparation adds beside the program it copies (corpus.ts Fixture), as text: the configuration
 * every side's `grizzle generate` reads, and the installations module it imports. Both are written into the side's
 * checkout under `test/oracle-corpus/<entry>/`, so the program's `#test/*` and `@bjornpagen/grizzle` imports resolve in the
 * side's own checkout, as they do in the tests that hold the program.
 */

/** The directory of the side's checkout a fixture is prepared in. */
export const fixtureDirectory = (entry: string): string => `test/oracle-corpus/${entry}`

/**
 * The configuration: the program's own default export (its settings and connection), its installations every login
 * the program exports and the outermost installation each of their bases stands in, its migrations directory `migrations` beside it.
 */
export const fixtureConfigText = (
	entry: string,
	program: string
): string => `import * as g from "@bjornpagen/grizzle"
import program from "#${fixtureDirectory(entry)}/${program}"

export default g.defineConfig({
	...program,
	installations: () => import("#${fixtureDirectory(entry)}/installations.ts"),
	migrations: "migrations"
})
`

/**
 * The installations: every login the program exports, and each installation they stand in, by its outermost schema (a login's
 * base no other login's base stands above), once each, as the README's own generate test derives them, so no list a
 * person keeps decides what is compiled.
 */
export const fixtureInstallationsText = (
	entry: string,
	program: string
): string => `import * as exported from "#${fixtureDirectory(entry)}/${program}"
import { levelOrder } from "#compiler/ir/desc.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { loginDescOf } from "#compiler/schema/world.ts"

const values = Object.values(exported)
export const logins = values.filter((value) => loginDescOf(value) !== undefined)
const levelsOf = (schema) => levelOrder(schemaDescOf(schema)).map((level) => level.name)
const tops = logins
	.map((login) => login.base)
	.filter((base) => !logins.some((other) => other.base.name !== base.name && levelsOf(other.base).includes(base.name)))
export const schemas = tops.filter((base, at) => tops.findIndex((other) => other.name === base.name) === at)
`
