/**
 * The reviewer door's SQL tool fixture (test/pg/sqltool/sql-tool.test.ts): content a reviewer reads whole (Item), a
 * relation it holds no grant on (Secret), the audit relation the door writes each call's statements to (ReviewRead), an
 * MCP endpoint whose SQL tool runs under the psql login `review` (64 connections), whose one principal `reviewer` reads
 * Item alone, with a budget of 2,000 characters, audited by `auditRead`; and the psql login `capped` of 2 connections,
 * which only the connection-limit check opens sessions as.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Item = g.relation("Item", { id: g.str.bytes(64), body: g.str.bytes(400) }, (i) => [i.id])
const Secret = g.relation("Secret", { id: g.str.bytes(64), email: g.str.bytes(200) }, (s) => [s.id])
const ReviewRead = g.relation("ReviewRead", { statement: g.str.bytes(2_000) }, (r) => [r.statement])
/** A learner by its identity, which no reviewer reads. */
const Learner = g.relation("Learner", { id: g.str.bytes(64), name: g.str.bytes(200) }, (l) => [
	l.id
])
/** The installation's pseudonym key: a secret no login is granted, one space of pseudonyms for every reviewer. */
const ReviewKey = g.relation("ReviewKey", { key: g.bytea.bytes(32) }, (k) => [k.key])
/**
 * Each learner's pseudonym: the SHA-256 of the installation's key framed with the learner's identity, so every reviewer
 * sees one learner under one pseudonym and none sees the identity or the key.
 */
const ReviewLearner = g.derivedRelationKeyed(
	"ReviewLearner",
	(r) => {
		const { l, k } = r.vars({ l: Learner, k: ReviewKey })
		return r
			.atom(Learner, { id: l.id })
			.atom(ReviewKey, { key: k.key })
			.project({ pseudonym: g.framedSha256(k.key, l.id) })
	},
	(h) => [h.pseudonym]
)

export const Review = g.schema(
	"Review",
	[Item, Secret, ReviewRead, Learner, ReviewKey, ReviewLearner],
	[]
)

/** Every item, the door's one program tool. */
export const items = g
	.query("items", Review)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, body: i.body }).project({ id: i.id, body: i.body })
	})

/** The audit of one SQL tool call: its statements. */
export const auditRead = g.updateProgram(
	"auditRead",
	Review,
	g.call,
	g
		.transition(Review)
		.params({ statements: g.relationParam({ statement: g.str.bytes(2_000) }) })
		.changes((u, p) => [u.insert(ReviewRead, p.statements)]),
	[],
	[],
	() => []
)

export const staff = g.principal("staff", Review, [], [items], [auditRead], [], [])
export const reviewer = g.principal("reviewer", Review, [], [], [], [g.guarded(ReviewLearner)], [])
export const policies = [
	g.readPolicy(staff, Item, (i) => [i.id, i.body], g.allTuples),
	// the audit reads what it writes (its insert's key probe), so the door's principal reads the audit whole
	g.readPolicy(staff, ReviewRead, (r) => [r.statement], g.allTuples),
	g.insertPolicy(staff, ReviewRead, g.allTuples),
	g.readPolicy(reviewer, Item, (i) => [i.id, i.body], g.allTuples),
	// the audit's rows, so a reviewer's read sees its own call's statements: the audit committed before the read
	g.readPolicy(reviewer, ReviewRead, (r) => [r.statement], g.allTuples)
]
export const door = g.loginRole("door", Review, [staff], 4, 2_000)
export const review = g.psqlLogin("review", Review, [reviewer], 64)
/** A login only the connection-limit check opens sessions as: its role's CONNECTION LIMIT is 2. */
export const capped = g.psqlLogin("capped", Review, [reviewer], 2)
/** A second reviewer, beside `review`: both see one learner under one pseudonym. */
export const peer = g.psqlLogin("peer", Review, [reviewer], 8)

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
