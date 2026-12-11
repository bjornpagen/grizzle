import { Effect } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { Id } from "#test/support/ids.ts"
import { compiledLogin } from "#test/support/served-login.ts"
import { firstCodes } from "#test/support/unit/live/openapi.fixtures.ts"

/**
 * The login whose OpenAPI document the client is opened over: a clerk reading one query of one relation, which reads no
 * context; an owner reading the same, which declares a context of a token's claims, so its calls send the token; and an
 * idle role its login's workloads serve no program of.
 */
const Item = relation("Item", { id: Id, n: int4 }, ["id"])
const Shop = schema("Shop", [Item], [])
const Session = context.claims("Session", { sub: Id })
const clerk = role(Shop, "clerk", wholeEntriesOf(Shop), { writes: {}, contexts: [], scope: {} })
const owner = role(Shop, "owner", wholeEntriesOf(Shop), {
	writes: {},
	contexts: [Session],
	scope: {}
})
const idle = role(Shop, "idle", wholeEntriesOf(Shop), { writes: {}, contexts: [], scope: {} })
/** The clerk's read, `items`: every item, live. */
export const clerkItems = query(clerk).rule((r) => {
	const { id, n } = v(clerk.relations.Item, "item")
	return r.match(clerk.relations.Item, { id, n }).find({ id, n })
})
const owned = query(owner).rule((r) => {
	const { id, n } = v(owner.relations.Item, "item")
	return r.match(owner.relations.Item, { id, n }).find({ id, n })
})
export const Desk = login(Shop, "desk", [clerk, owner, idle], {
	connections: 1000,
	sla: { millis: 600_000 },
	workload: [workload(clerk, { items: clerkItems }), workload(owner, { owned })]
})

/** Desk's roles, each by its name, and whether it declares a context of a token's claims. */
export const deskRoles = [
	{ role: clerk.name, token: false },
	{ role: owner.name, token: true },
	{ role: idle.name, token: false }
] as const

/** Desk's OpenAPI document, as `grizzle generate` writes it, read as data. */
export const deskDocument: unknown = await compiledLogin(Desk, firstCodes).pipe(
	Effect.map((compiled) => jsonOf(compiled.entry.openapi)),
	Effect.scoped,
	Effect.runPromise
)
