/**
 * The reviewer door's SQL tool fixture (test/pg/sqltool/sql-tool.test.ts): content a reviewer reads whole (Item), a
 * relation it holds no grant on (Secret), the audit relation the door writes each call's statements to (ReviewRead), an
 * MCP endpoint whose SQL tool runs under the psql login `review` (64 connections), whose one principal `reviewer` reads
 * Item alone, with a budget of 2,000 characters, audited by `auditRead`; and the psql login `capped` of 2 connections,
 * which only the connection-limit check opens sessions as.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Item = g.relation("Item", { id: g.str.bytes(64), body: g.str.bytes(400) }, (i) => [i.id])
const Secret = g.relation("Secret", { id: g.str.bytes(64), email: g.str.bytes(200) }, (s) => [s.id])
const ReviewRead = g.relation("ReviewRead", { statement: g.str.bytes(2_000) }, (r) => [r.statement])

export const Review = g.schema("Review", [Item, Secret, ReviewRead], [])

/** Every item, the door's one program tool. */
export const items = g
	.query("items", Review)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, body: i.body }).project({ id: i.id, body: i.body })
	})

/** The audit of one SQL tool call: its statements. */
export const auditRead = g
	.updateProgram("auditRead", Review, g.call)
	.params({ statements: g.relationParam({ statement: g.str.bytes(2_000) }) })
	.changes((u, p) => [u.insert(ReviewRead, p.statements)], [])

export const staff = g.principal("staff", Review, [], [items], [auditRead], [], [])
export const reviewer = g.principal("reviewer", Review, [], [], [], [], [])
export const policies = [
	g.readPolicy(staff, Item, (i) => [i.id, i.body], g.allTuples),
	g.insertPolicy(staff, ReviewRead, g.allTuples),
	g.readPolicy(reviewer, Item, (i) => [i.id, i.body], g.allTuples)
]
export const door = g.loginRole("door", Review, [staff], 4, 2_000)
export const review = g.psqlLogin("review", Review, [reviewer], 64)
/** A login only the connection-limit check opens sessions as: its role's CONNECTION LIMIT is 2. */
export const capped = g.psqlLogin("capped", Review, [reviewer], 2)

export const doorMcp = g.mcp(
	"reviewDoor",
	Review,
	"Review",
	"Reads the review projection.",
	g.appsRead,
	[g.tool(items, "Items", g.unconfirmed, g.noView)],
	[g.sqlTool(review, 2_000, auditRead)],
	[]
)
